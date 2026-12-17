//! keygen: where the seed lives, and what the person is told (the key-custody review, 17 Dec). Test data only.
use ibf_seal::keys;
use std::path::Path;

#[test]
fn synced_folders_and_git_work_trees_are_warned_about() {
    for p in ["C:/Users/a/OneDrive - RME/keys/x.seed", "/home/a/Dropbox/x.seed", "/Users/a/iCloud Drive/x.seed", "/Users/a/Library/Mobile Documents/x.seed", "D:/Google Drive/x.seed"] {
        assert!(keys::synced_folder_warning(Path::new(p)).is_some(), "{p}");
    }
    assert!(keys::synced_folder_warning(Path::new("/home/a/private/x.seed")).is_none());
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("work/.git")).unwrap();
    std::fs::create_dir_all(d.path().join("work/sub")).unwrap();
    let w = keys::synced_folder_warning(&d.path().join("work/sub/x.seed")).expect("inside a git work tree");
    assert!(w.contains("git"), "{w}");
}

#[test]
fn keygen_tells_the_person_it_is_the_only_copy_and_there_is_no_recovery() {
    let d = tempfile::tempdir().unwrap();
    let out = d.path().join("OneDrive").join("k.seed");
    std::fs::create_dir_all(out.parent().unwrap()).unwrap();
    let (fp, warnings) = keys::keygen(out.to_str().unwrap()).unwrap();
    assert_eq!(fp.len(), 96);
    let all = warnings.join("\n");
    assert!(all.contains("ONLY copy") && all.contains("NO recovery"), "{all}");
    assert!(all.contains("plain form") && all.contains("encrypted"), "{all}");
    assert!(all.contains("deterministic"), "{all}");
    assert!(all.contains("fingerprint"), "{all}");
    assert!(all.contains("synced folder"), "{all}");
    // it never prints the seed
    let seed = std::fs::read(&out).unwrap();
    assert!(!all.contains(&hex::encode(&seed)));
    // and never overwrites
    assert!(keys::keygen(out.to_str().unwrap()).is_err());
}
