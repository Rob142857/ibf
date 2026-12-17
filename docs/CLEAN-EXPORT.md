# Clean export recipe (rule M3, DRAFT 17 Dec 2026)

Why: a phone photo, a screen recording or a voice memo carries metadata (GPS, device serial, time zone, software, thumbnails, edit history) and extra boxes or chunks. The v0.3 checker is an allow-list: it FAILS such a file. This page says how to turn a source file into one the checker accepts. **Status (17 Dec): the three audio commands (WAV, FLAC, Ogg Opus) were RUN against the class A walkers and PASS with the flags shown; the image commands (ImageMagick, jpegtran, cwebp) are UNTESTED (the tools could not be installed on the test PC); MP4 (with the `-bsf:v` filter) and WebM were also run and PASS.** Results come from the checker owner's test run; this page is updated as more commands are run. A pass means "structure checked", not "safe" or "anonymous" (spec section 8b): the recipe cannot remove what is inside the picture or the sound (faces, voices, backgrounds, sensor noise, encoder fingerprints).

Always do this first: keep the original file somewhere safe. The clean copy is a new file; its hash is what gets sealed.

## What the checker accepts (the contract, from the walkers)
- **PNG:** chunks IHDR, PLTE, tRNS, IDAT, IEND, gAMA, sRGB, cHRM, pHYs, sBIT only; non-interlaced; pixel data exact.
- **JPEG:** JFIF without a thumbnail, plus DQT, DHT, SOF0 or SOF2, DRI, SOS only; no Exif, ICC, COM, XMP, MPF; baseline or progressive.
- **WebP:** VP8 or VP8L (+ ALPH); no animation, no metadata chunks.
- **CSV/TSV:** UTF-8, NFC, no BOM, LF only, fixed column count, no multi-line cells, no cell starting `=`, `+`, `-`, `@` unless a plain number.
- **JSON:** strict (no duplicate keys, depth at most 32).
- **WAV:** PCM or float only, no `bext`, `iXML`, `LIST/INFO`. **FLAC / Ogg (Opus or Vorbis, one stream):** no picture block, minimal comment header. **MP4 (narrow profile):** non-fragmented, one video and one audio track, no `udta` location, no `elst` edits, creation and modification times zero. **WebM:** no `Tags`, `Chapters`, `Attachments`, `DateUTC`, `MuxingApp`, `WritingApp`, `SegmentUID` or `Title`.
(Class A and V walkers are being built; their exact lists will replace this paragraph.)

## Commands (UNTESTED starting points; you need the tools installed)
Replace `in` and `out` with real names.

| Source | Command | Note |
|---|---|---|
| Any image to PNG (UNTESTED) | `magick in.heic -strip -define png:exclude-chunk=date,time,text,ztxt,itxt,exif,iccp,bkgd -interlace none out.png` | `-strip` removes profiles and comments; the exclude list drops time and text chunks. |
| Any image to JPEG (UNTESTED) | `magick in.jpg -strip -interlace Plane -sampling-factor 4:2:0 -quality 90 out.jpg`, then `jpegtran -copy none -optimize out.jpg > out2.jpg` | `jpegtran -copy none` drops every marker except the picture; check no COM or APPn remains. |
| Any image to WebP (UNTESTED) | `cwebp -metadata none -q 90 in.png -o out.webp` | no animation: do not feed it a GIF or an animated WebP. |
| Audio to WAV | `ffmpeg -i in -map 0:a:0 -map_metadata -1 -fflags +bitexact -flags:a +bitexact -c:a pcm_s16le out.wav` | **TESTED PASS.** The two `bitexact` flags are mandatory: without them, and with a source tag, ffmpeg writes `LIST/INFO` and the walker FAILS ("LIST not on allow-list"). |
| Audio to FLAC | `ffmpeg -i in -map 0:a:0 -map_metadata -1 -fflags +bitexact -flags:a +bitexact -c:a flac out.flac` | **TESTED PASS.** No cover art (`-map 0:a:0` takes audio only). The file carries a STREAMINFO, a VORBIS_COMMENT with vendor `ffmpeg` and zero comments, and an all-zero PADDING block (allowed). Without `-fflags +bitexact` the vendor is the ffmpeg version string and the walker FAILS ("vendor not on allow-list"). |
| Audio to Ogg Opus | `ffmpeg -i in -map 0:a:0 -map_metadata -1 -fflags +bitexact -flags:a +bitexact -c:a libopus out.opus` | **TESTED PASS** with one stream. ffmpeg STILL writes one comment `encoder=Lavc libopus` even with `-map_metadata -1`; the walker allows exactly that string and the vendor `ffmpeg`. Without bitexact the walker FAILS. |
| Video to MP4 (TESTED PASS with the `-bsf:v` filter) | `ffmpeg -i in -map 0:v:0 -map 0:a:0 -map_metadata -1 -map_chapters -1 -fflags +bitexact -flags:v +bitexact -flags:a +bitexact -c:v libx264 -bsf:v filter_units=remove_types=6 -c:a aac -movflags +faststart out.mp4` | one video and one audio track only: this drops GoPro and phone data tracks. **Without `-bsf:v filter_units=remove_types=6` the file FAILS:** x264 writes its settings text in an H.264 SEI NAL; `-x264-params no-info=1` does not remove it. `bitexact` removes times. ffmpeg still writes one edit-list entry, the compressor name `Lavc libx264`, an empty `udta` shell and handler names `VideoHandler`/`SoundHandler`; the walker allows exactly these. |
| Video to WebM (TESTED PASS) | `ffmpeg -i in -map 0:v:0 -map 0:a:0 -map_metadata -1 -map_chapters -1 -fflags +bitexact -flags:v +bitexact -flags:a +bitexact -c:v libvpx-vp9 -c:a libopus out.webm` | ffmpeg always writes `MuxingApp`/`WritingApp` as `Lavf` and a `Tags` element with `DURATION` and `ENCODER` only; the walker allows exactly that (a stricter file needs another muxer). `DateUTC`, `SegmentUID` and `Title` must be absent (they are, with `-map_metadata -1` and bitexact). |
| Table | Save as CSV or TSV UTF-8 without BOM, LF line endings; no formula cells | If a value must start with `-`, write it as a plain number or add a leading space. |

## Images with Python Pillow (no ImageMagick needed; TESTED on synthetic files, 17 Dec)
Pillow is often already installed. The idea: rebuild the picture from its pixels only, then save without any metadata. Tested with Pillow 13.0.0 on a 64 x 48 test picture: the JPEG, PNG and WebP outputs PASS the class T image walkers, and a control JPEG carrying Exif, a comment and a camera tag FAILS ("JPEG marker 0xffe1 not on the allow-list"). Limits: a synthetic file, not a real phone photo; JPEG and WebP are re-encoded (lossy, a second generation); a phone photo with an embedded colour profile loses it (colours can shift slightly); animated or multi-frame images are not handled (the first frame only is kept in `convert`).
```python
from PIL import Image
def clean(src, dst):
    s = Image.open(src).convert("RGB")            # drops palettes, alpha and profiles
    c = Image.new("RGB", s.size)
    c.putdata(list(s.getdata()))                  # pixels only: no Exif, ICC, comment, XMP or thumbnail travels with it
    if dst.endswith(".png"):  c.save(dst, optimize=True)                      # no pnginfo
    if dst.endswith(".jpg"):  c.save(dst, quality=90, optimize=True, subsampling=2)   # no exif, icc or comment arguments
    if dst.endswith(".webp"): c.save(dst, quality=90, method=4, exif=b"", xmp=b"")
```
Then run the checker on the package as below. A pass is "structure checked", not "anonymous" (see the top of this page).

## After the export
1. Run the checker on the package: `node tools/ibf-check/ibf-check.mjs <package>`. A blob that FAILS says which rule; fix the file, not the checker.
2. Do not hand-edit a file after exporting; export again from the original.
3. Record how the clean copy was made in the blob's provenance record (tool, version, command), so the step is on the record.
4. If the checker still FAILS on a file that looks clean, the file is not accepted: ask the standard's owners; do not weaken the rule.

## What this does not do
It does not blur faces, mute voices, hide a street sign in a video, or make a recording anonymous. Review the content before you seal it: sealing and pinning are permanent.
