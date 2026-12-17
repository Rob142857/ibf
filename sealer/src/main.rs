use clap::{Parser, Subcommand};
use ibf_seal::pkg::Package;
use ibf_seal::verify::{verify, Status, VerifyOpts};
use ibf_seal::{bundle, keyhist, keys, proof, seal, util};
use std::path::PathBuf;
use std::process::ExitCode;

#[derive(Parser)]
#[command(name = "ibf-seal", version, about = "Seal and verify IBF page-image book releases (offline)")]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Make a new 32-byte signing seed file (never overwrites) and print the public key fingerprint.
    Keygen {
        #[arg(long)]
        out: String,
    },
    /// Print the public key fingerprint for a seed (the seed itself is never printed).
    Fingerprint {
        #[arg(long)]
        seed: String,
    },
    /// Seal a package folder: writes seal/manifest.json, release.json, release.sig, editions/, publisher-key.json.
    Seal {
        package: PathBuf,
        #[arg(long, help = "seed file path, or - to read it from a pipe (pipe it, never type it: a terminal would echo it)")]
        seed: String,
        #[arg(long)]
        collection: String,
        #[arg(long)]
        release: String,
        #[arg(long, help = "edition number N: the edition id is <collection>.r<N>")]
        edition: u32,
        #[arg(long)]
        publisher: String,
        #[arg(long)]
        rights_basis: String,
        #[arg(long, help = "RFC 3339 UTC with Z; default: now")]
        asserted_at: Option<String>,
        #[arg(long, default_value = "")]
        prev_release_root: String,
        #[arg(long, help = "file of piece ids to gate, one per line")]
        gated_list: Option<PathBuf>,
        #[arg(long, default_value_t = 0)]
        decoys: usize,
        #[arg(long, help = "where to write the private gated salts (required with --gated-list; keep it OUT of the package)")]
        gated_out: Option<PathBuf>,
    },
    /// Check a package folder or bundle zip, rule by rule. Exit 0 only if every rule passes.
    Verify {
        path: PathBuf,
        #[arg(long, help = "trusted key fingerprint (SHA3-384 hex of the public key) of the key that signed the release")]
        pin: Option<String>,
        #[arg(long, help = "publisher-key.json from a source you trust (the publisher's own site); revocations are taken from it")]
        key_history: Option<PathBuf>,
        #[arg(long, help = "bundle holds only seal/ (no pieces, no images)")]
        seal_only: bool,
        #[arg(long, help = "pieces are present but image files are not")]
        no_media: bool,
        #[arg(long, help = "gated salts file (a granted reader, or the publisher's own full package)")]
        gated_salts: Option<PathBuf>,
        #[arg(long)]
        json: bool,
    },
    /// Make an inclusion proof for one public piece.
    Proof {
        package: PathBuf,
        piece_id: String,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long, help = "wrap the proof, release, signature and key history in one ibf-bundle/1 file")]
        bundle: bool,
    },
    /// Make ONE proof (ibf-proof/2) for a run of consecutive public pieces, with its two neighbours.
    ProofRange {
        package: PathBuf,
        #[arg(long, conflicts_with_all = ["from", "to"], help = "a piece id: it and everything under it (a leaf and all its lines)")]
        prefix: Option<String>,
        #[arg(long, requires = "to", help = "first piece id of the run")]
        from: Option<String>,
        #[arg(long, requires = "from", help = "last piece id of the run")]
        to: Option<String>,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long, help = "wrap the proof, release, signature and key history in one ibf-bundle/1 file")]
        bundle: bool,
    },
    /// Check a one-file bundle. Needs --pin or --key-history you trust, or the answer is NOT PROVEN.
    VerifyBundle {
        bundle: PathBuf,
        #[command(flatten)]
        expect: ExpectArgs,
        #[arg(long)]
        pin: Option<String>,
        #[arg(long)]
        key_history: Option<PathBuf>,
    },
    /// Check a proof file against a trusted release root.
    VerifyProof {
        proof: PathBuf,
        #[arg(long, conflicts_with = "package", help = "a release root you already trust")]
        root: Option<String>,
        #[arg(long, help = "take the root from a package or bundle; needs --pin or --key-history")]
        package: Option<PathBuf>,
        #[arg(long)]
        pin: Option<String>,
        #[arg(long)]
        key_history: Option<PathBuf>,
        #[command(flatten)]
        expect: ExpectArgs,
    },
    /// Write a salts file holding ONE piece's salt, to give to one granted reader.
    Grant {
        salts: PathBuf,
        piece_id: String,
        #[arg(long)]
        out: PathBuf,
    },
    /// Add a new key to seal/publisher-key.json, endorsed by the current key.
    Rotate {
        package: PathBuf,
        #[arg(long)]
        old_seed: String,
        #[arg(long)]
        new_seed: String,
        #[arg(long)]
        at: Option<String>,
    },
    /// Record a key as revoked from a time, signed by that key or a later one.
    Revoke {
        package: PathBuf,
        #[arg(long)]
        seed: String,
        #[arg(long)]
        fingerprint: String,
        #[arg(long)]
        at: Option<String>,
    },
}

fn write_json(v: &serde_json::Value, out: Option<PathBuf>) -> Result<(), String> {
    let text = String::from_utf8(seal::pretty(v)).unwrap();
    match out {
        Some(o) => std::fs::write(&o, text).map_err(|e| format!("cannot write the file: {}", e.kind())),
        None => {
            print!("{text}");
            Ok(())
        }
    }
}

/// Exit code 4: a file whose `format` names a version this tool does not know. Never PASS, never a plain FAIL.
const UNKNOWN_VERSION: u8 = 4;

fn unknown_version(v: &serde_json::Value, known: &[&str]) -> Option<String> {
    let f = v.get("format")?.as_str()?;
    let family = f.rsplit_once('/').map(|(a, _)| a)?;
    if known.contains(&f) {
        return None;
    }
    if known.iter().any(|k| k.rsplit_once('/').map(|(a, _)| a) == Some(family)) {
        Some(f.to_string())
    } else {
        None
    }
}

/// What was cited. Anything given must match the proof (and the signed release and edition record), or the check FAILS.
#[derive(clap::Args, Debug, Default)]
struct ExpectArgs {
    #[arg(long, help = "the cited page or id prefix: the proof's selector must be exactly this prefix")]
    expect_prefix: Option<String>,
    #[arg(long, num_args = 2, value_names = ["FIRST", "LAST"], help = "the cited range: the proof's selector must be exactly this range")]
    expect_range: Option<Vec<String>>,
    #[arg(long, help = "the cited single piece id (an ibf-proof/1)")]
    expect_piece: Option<String>,
    #[arg(long, help = "the cited edition id (a bundle only): must equal the signed edition record's edition_id")]
    expect_edition: Option<String>,
    #[arg(long, help = "the cited release digest, at least 16 hex characters (a bundle only)")]
    expect_digest: Option<String>,
}

impl ExpectArgs {
    fn to_expect(&self) -> Result<proof::Expect, String> {
        Ok(proof::Expect {
            prefix: self.expect_prefix.clone(),
            range: match &self.expect_range {
                Some(v) if v.len() == 2 => Some((v[0].clone(), v[1].clone())),
                None => None,
                _ => return Err("--expect-range needs two ids".into()),
            },
            piece: self.expect_piece.clone(),
            edition_id: self.expect_edition.clone(),
            digest: self.expect_digest.clone(),
        })
    }
}

fn read_json(p: &PathBuf) -> Result<serde_json::Value, String> {
    let b = std::fs::read(p).map_err(|e| format!("cannot read {}: {}", p.display(), e.kind()))?;
    ibf_seal::canon::parse_strict(&b).map_err(|e| format!("{}: {e}", p.display()))
}

fn run(cli: Cli) -> Result<u8, String> {
    match cli.cmd {
        Cmd::Keygen { out } => {
            let (fp, warnings) = keys::keygen(&out)?;
            println!("{fp}");
            for w in warnings {
                eprintln!("{w}");
            }
            Ok(0)
        }
        Cmd::Fingerprint { seed } => {
            let s = keys::read_seed(&seed)?;
            println!("{}", keys::fingerprint(&keys::public_key(&s)));
            Ok(0)
        }
        Cmd::Seal { package, seed, collection, release, edition, publisher, rights_basis, asserted_at, prev_release_root, gated_list, decoys, gated_out } => {
            let s = keys::read_seed(&seed)?;
            let gated_ids: Vec<String> = match &gated_list {
                Some(p) => std::fs::read_to_string(p)
                    .map_err(|e| format!("cannot read the gated list: {}", e.kind()))?
                    .lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect(),
                None => vec![],
            };
            let p = seal::SealParams {
                collection,
                release,
                edition,
                publisher,
                rights_basis,
                asserted_at: asserted_at.unwrap_or_else(util::now_utc),
                prev_release_root,
                gated_ids,
                decoys,
                gated_out,
            };
            let out = seal::seal(&package, &s, &p, &mut |n| util::random_bytes(n))?;
            println!("sealed {} leaves", out.count);
            println!("edition_id      {}", out.edition_id);
            println!("release_root    {}", out.release_root);
            println!("release_digest  {}", out.release_digest);
            println!("manifest_hash   {}", out.manifest_hash);
            println!("edition_hash    {}", out.edition_hash);
            println!("key fingerprint {}", out.fingerprint);
            Ok(0)
        }
        Cmd::Verify { path, pin, key_history, seal_only, no_media, gated_salts, json } => {
            let pkg = Package::open(&path)?;
            for (f, known) in [("seal/release.json", ["ibf-release/1"]), ("seal/manifest.json", ["ibf-manifest/1"])] {
                if let Some(raw) = pkg.read(f) {
                    if let Ok(v) = ibf_seal::canon::parse_strict(&raw) {
                        if let Some(u) = unknown_version(&v, &known) {
                            println!("UNKNOWN VERSION: {f} is {u}; this tool reads {}. It says nothing about whether the package is good.", known[0]);
                            return Ok(UNKNOWN_VERSION);
                        }
                    }
                }
            }
            let salts = match gated_salts {
                Some(p) => Some(seal::salts_map(&read_json(&p)?)?),
                None => None,
            };
            let kh = match key_history {
                Some(p) => Some(read_json(&p)?),
                None => None,
            };
            let rep = verify(&pkg, &VerifyOpts { pin, seal_only, no_media, gated_salts: salts, key_history: kh });
            let verdict = if !rep.ok() {
                "FAILED"
            } else if !rep.trusted {
                "NOT PROVEN (every rule passed, but the signer was not confirmed by --pin or --key-history)"
            } else if !rep.partial.is_empty() {
                "PASS (PARTIAL: some checks were not run, see notes)"
            } else {
                "PASS (all rules pass)"
            };
            if json {
                let rs: Vec<_> = rep
                    .results
                    .iter()
                    .map(|r| serde_json::json!({"rule": r.rule, "status": format!("{:?}", r.status).to_uppercase(), "piece": r.piece, "message": r.msg}))
                    .collect();
                println!("{}", serde_json::to_string_pretty(&serde_json::json!({
                    "ok": rep.ok(), "proven": rep.proven(), "verdict": verdict, "results": rs, "release_root": rep.release_root,
                    "release_digest": rep.release_digest, "edition_hash": rep.edition_hash,
                    "key_fingerprint": rep.fingerprint, "notes": rep.notes, "partial": rep.partial,
                    "unicode_tables": rep.unicode_version})).unwrap());
            } else {
                for r in &rep.results {
                    let st = match r.status {
                        Status::Pass => "PASS",
                        Status::Fail => "FAIL",
                        Status::Skip => "SKIP",
                        Status::NotRun => "----",
                    };
                    if r.status == Status::Fail {
                        println!("{st} {} [{}] {}", r.rule, r.piece, r.msg);
                    } else {
                        println!("{st} {} {}", r.rule, r.msg);
                    }
                }
                for n in rep.notes.iter().chain(rep.partial.iter()) {
                    println!("note: {n}");
                }
                println!("note: text checked against Unicode {} normalisation tables", rep.unicode_version);
                if let Some(x) = &rep.release_root {
                    println!("release_root   {x}");
                }
                if let Some(x) = &rep.release_digest {
                    println!("release_digest {x}");
                }
                if let Some(x) = &rep.fingerprint {
                    println!("signing key    {x}");
                }
                println!("RESULT: {verdict}");
            }
            Ok(if !rep.ok() { 1 } else if !rep.trusted { 3 } else { 0 })
        }
        Cmd::Proof { package, piece_id, out, bundle: wrap } => {
            let pkg = Package::open(&package)?;
            let mut p = proof::make_proof(&pkg, &piece_id).map_err(|f| f.to_string())?;
            if wrap {
                p = bundle::make_bundle(&pkg, p).map_err(|f| f.to_string())?;
            }
            write_json(&p, out)?;
            Ok(0)
        }
        Cmd::ProofRange { package, prefix, from, to, out, bundle: wrap } => {
            let pkg = Package::open(&package)?;
            let sel = match (&prefix, &from, &to) {
                (Some(p), None, None) => proof::Select::Prefix(p),
                (None, Some(a), Some(b)) => proof::Select::Range(a, b),
                _ => return Err("give --prefix <id>, or --from <id> --to <id>".into()),
            };
            let mut p = proof::make_range_proof(&pkg, sel).map_err(|f| f.to_string())?;
            if wrap {
                p = bundle::make_bundle(&pkg, p).map_err(|f| f.to_string())?;
            }
            write_json(&p, out)?;
            Ok(0)
        }
        Cmd::VerifyBundle { bundle: bf, pin, key_history, expect } => {
            let b = read_json(&bf)?;
            if let Some(u) = unknown_version(&b, &["ibf-bundle/1"]) {
                println!("UNKNOWN VERSION: this bundle is {u}; this tool reads ibf-bundle/1. It says nothing about whether the bundle is good.");
                return Ok(UNKNOWN_VERSION);
            }
            if let Some(u) = unknown_version(&b["proof"], &["ibf-proof/1", "ibf-proof/2"]).or_else(|| unknown_version(&b["release"], &["ibf-release/1"])) {
                println!("UNKNOWN VERSION: the bundle holds {u}, which this tool does not read.");
                return Ok(UNKNOWN_VERSION);
            }
            let kh = match key_history {
                Some(f) => Some(read_json(&f)?),
                None => None,
            };
            let r = bundle::check_bundle_expect(&b, pin, kh, &expect.to_expect()?);
            for l in &r.lines {
                println!("{l}");
            }
            for n in &r.notes {
                println!("note: {n}");
            }
            if !r.signed || !r.proof_ok {
                return Ok(1);
            }
            if !r.trusted {
                println!("NOT PROVEN: the proof is sound and the release signature is valid, but the signer is only the key the file names. Give --pin <fingerprint> or --key-history from a source you trust.");
                return Ok(3);
            }
            if !r.complete_tail {
                println!("PARTIAL: the run is proven, but its end is not proven to be the end of the public pieces (the next entry is hidden).");
            }
            Ok(0)
        }
        Cmd::VerifyProof { proof: pf, root, package, pin, key_history, expect } => {
            let ex = expect.to_expect()?;
            if ex.edition_id.is_some() || ex.digest.is_some() {
                return Err("--expect-edition and --expect-digest need a bundle (verify-bundle): a bare proof carries no edition".into());
            }
            let p = read_json(&pf)?;
            if let Some(u) = unknown_version(&p, &["ibf-proof/1", "ibf-proof/2"]) {
                println!("UNKNOWN VERSION: this proof is {u}; this tool reads ibf-proof/1 and ibf-proof/2. It says nothing about whether the proof is good.");
                return Ok(UNKNOWN_VERSION);
            }
            let (trusted, expect): (String, Option<(String, String)>) = match (root, package) {
                (Some(r), None) => (r, None),
                (None, Some(pk)) => {
                    let pkg = Package::open(&pk)?;
                    let kh = match key_history {
                        Some(f) => Some(read_json(&f)?),
                        None => None,
                    };
                    let rep = verify(&pkg, &VerifyOpts { seal_only: true, pin, key_history: kh, ..Default::default() });
                    for r in rep.results.iter().filter(|r| matches!(r.rule, "S0" | "S2" | "S3")) {
                        if r.status != Status::Pass {
                            return Err(format!("the package does not verify ({} {}); no root to trust", r.rule, r.msg));
                        }
                    }
                    if !rep.trusted {
                        println!("NOT PROVEN: the release in this package is signed by a key you have not confirmed. Give --pin <fingerprint> or --key-history <publisher-key.json from a source you trust>.");
                        return Ok(3);
                    }
                    let man = pkg.read("seal/manifest.json").ok_or("no manifest")?;
                    let man: serde_json::Value = ibf_seal::canon::parse_strict(&man)?;
                    let c = man["collection"].as_str().unwrap_or("").to_string();
                    let r = man["release"].as_str().unwrap_or("").to_string();
                    (rep.release_root.ok_or("no release root")?, Some((c, r)))
                }
                _ => return Err("give --root <release_root> or --package <path> with --pin or --key-history".into()),
            };
            if let Err(f) = proof::check_selector_expect(&p, &ex) {
                println!("FAIL {f}");
                return Ok(1);
            }
            match proof::check_any(&p, &trusted, expect.as_ref().map(|(c, r)| (c.as_str(), r.as_str()))) {
                Ok((m, complete)) => {
                    println!("PASS {m}");
                    if !complete {
                        println!("PARTIAL: the run is proven, but its end is not proven to be the end of the public pieces (the next entry is hidden).");
                    }
                    Ok(0)
                }
                Err(f) => {
                    println!("FAIL {f}");
                    Ok(1)
                }
            }
        }
        Cmd::Grant { salts, piece_id, out } => {
            let g = seal::grant_one(&read_json(&salts)?, &piece_id)?;
            seal::write_private_new(&out, &seal::pretty(&g))?;
            println!("wrote the salt for {piece_id}");
            Ok(0)
        }
        Cmd::Rotate { package, old_seed, new_seed, at } => {
            if old_seed == "-" && new_seed == "-" {
                return Err("only one seed can come from stdin".into());
            }
            let (o, n) = (keys::read_seed(&old_seed)?, keys::read_seed(&new_seed)?);
            let fp = keyhist::rotate(&package, &o, &n, &at.unwrap_or_else(util::now_utc))?;
            println!("new key added to the history: {fp}");
            Ok(0)
        }
        Cmd::Revoke { package, seed, fingerprint, at } => {
            let s = keys::read_seed(&seed)?;
            keyhist::revoke(&package, &s, &fingerprint, &at.unwrap_or_else(util::now_utc))?;
            println!("revocation recorded for {fingerprint}");
            Ok(0)
        }
    }
}

fn main() -> ExitCode {
    match run(Cli::parse()) {
        Ok(c) => ExitCode::from(c),
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::from(2)
        }
    }
}
