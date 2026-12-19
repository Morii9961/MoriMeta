// SPDX-License-Identifier: GPL-3.0-or-later
//! Any field by its tags (DECISIONS D-19): the batch editor sets or clears a field the user picks
//! from the Library columns. A field is one or more tag locations; the first is always written,
//! the others only where the file already has them, so that the places a file uses stay in step
//! (as Copyright does). What may never be written is listed here (SECURITY_MODEL §4.3) and is
//! refused both when planning and again by the engine.

use serde::{Deserialize, Serialize};

use crate::iptc;
use crate::plan::{
    ChangeKind, EntryStatus, Expect, FieldChange, FieldPlan, TagOp, Target, read_key,
};
use crate::snapshot::Snapshot;
use crate::value::{TextKind, validate_text};

/// Groups whose tags are never written: file-system pseudo-tags, computed tags, MakerNotes.
const FORBIDDEN_GROUPS: &[&str] = &["system", "file", "composite", "makernotes", "extra"];

/// Tags never written, in any group: file-system side effects, outside files, and binary blocks
/// (maker notes, colour profile, embedded images) that no one types.
const FORBIDDEN_TAGS: &[&str] = &[
    "filename",
    "directory",
    "testname",
    "hardlink",
    "symlink",
    "filepermissions",
    "fileattributes",
    "filemodifydate",
    "filecreatedate",
    "fileaccessdate",
    "fileinodechangedate",
    "fileuserid",
    "filegroupid",
    "geotag",
    "geosync",
    "geotime",
    "makernotes",
    "icc_profile",
    "thumbnailimage",
    "previewimage",
    "jpgfromraw",
    "jumbf",
];

/// Whole-group deletes allowed: only the GPS directory (Remove GPS, METADATA_MODEL).
const GROUP_DELETES: &[&str] = &["gps:all"];

/// Why `name` may not be written, if so (SECURITY_MODEL §4.3).
pub fn check_writable(name: &str) -> Result<(), String> {
    let lower = name.to_ascii_lowercase();
    let (group, tag) = lower.rsplit_once(':').unwrap_or(("", lower.as_str()));
    if group.split(':').any(|g| FORBIDDEN_GROUPS.contains(&g)) {
        return Err("a file-system, computed or maker-notes tag".into());
    }
    if FORBIDDEN_TAGS.contains(&tag) {
        return Err("a tag that is never written".into());
    }
    if (tag == "all" || tag == "*") && !GROUP_DELETES.contains(&lower.as_str()) {
        return Err("a whole-group write".into());
    }
    Ok(())
}

/// At most this many locations per field and values per list.
pub const MAX_TAGS: usize = 8;
pub const MAX_VALUES: usize = 200;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum TagEdit {
    /// `tags`: family-1 names (`IFD0:Model`), the first always written. Several values write a list.
    Set {
        tags: Vec<String>,
        values: Vec<String>,
    },
    Clear {
        tags: Vec<String>,
    },
}

impl TagEdit {
    pub fn tags(&self) -> &[String] {
        match self {
            TagEdit::Set { tags, .. } | TagEdit::Clear { tags } => tags,
        }
    }

    /// The field's name in Preview and History: its first location.
    pub fn field(&self) -> &str {
        self.tags().first().map_or("", String::as_str)
    }

    pub fn validate(&self) -> Result<(), String> {
        let tags = self.tags();
        if tags.is_empty() || tags.len() > MAX_TAGS {
            return Err(format!("a field has 1 to {MAX_TAGS} tags"));
        }
        for t in tags {
            if !t.contains(':') {
                return Err(format!("{t}: name the tag with its group (IFD0:Model)"));
            }
            check_writable(t).map_err(|why| format!("{t} cannot be written: {why}"))?;
        }
        if let TagEdit::Set { values, .. } = self {
            if values.is_empty() || values.len() > MAX_VALUES {
                return Err(format!("1 to {MAX_VALUES} values"));
            }
            for v in values {
                validate_text(v, TextKind::MultiLine)
                    .map_err(|e| format!("{}: {v:?}: {e}", self.field()))?;
            }
        }
        Ok(())
    }
}

/// Whether ExifTool's reading `read` is the value typed as `typed`: the same text, or, for a
/// typed number, the same number followed by a unit (`50` reads back as `50.0 mm`).
pub fn same_value(typed: &str, read: &str) -> bool {
    if typed == read {
        return true;
    }
    let Ok(want) = typed.trim().parse::<f64>() else {
        return false;
    };
    let read = read.trim();
    let end = read
        .find(|c: char| !(c.is_ascii_digit() || matches!(c, '.' | '-' | '+')))
        .unwrap_or(read.len());
    let (number, unit) = read.split_at(end);
    unit.chars().all(|c| c.is_alphabetic() || c == ' ')
        && number.parse::<f64>().is_ok_and(|got| got == want)
}

/// Every value of `read` is the corresponding typed value ([`same_value`]).
pub fn same_values(typed: &[String], read: &[String]) -> bool {
    typed.len() == read.len() && typed.iter().zip(read).all(|(t, r)| same_value(t, r))
}

fn is_xmp(tag: &str) -> bool {
    tag.get(..3).is_some_and(|g| g.eq_ignore_ascii_case("xmp"))
}

/// The value of the first location the snapshot has.
fn first_value(s: &Snapshot, tags: &[&str]) -> Option<Vec<String>> {
    tags.iter().find_map(|t| s.list(read_key(t)))
}

pub fn plan_target(t: &Target, edit: &TagEdit) -> FieldPlan {
    if let Err(why) = edit.validate() {
        return FieldPlan::blocked(why);
    }
    let all: Vec<&str> = edit.tags().iter().map(String::as_str).collect();
    let mut notes = Vec::new();
    // the file that is written and the locations it may get
    let (written, places, before) = match t {
        Target::Embedded(s) => (Some(*s), all.clone(), first_value(s, &all)),
        Target::Sidecar { raw, sidecar } => {
            let xmp: Vec<&str> = all.iter().copied().filter(|t| is_xmp(t)).collect();
            if xmp.is_empty() {
                return FieldPlan {
                    status: EntryStatus::Unsupported(format!(
                        "{} is not an XMP tag: the RAW file is never written, and its sidecar holds XMP only",
                        edit.field()
                    )),
                    change: None,
                    ops: vec![],
                    expect: vec![],
                    notes: vec![],
                };
            }
            if let TagEdit::Clear { .. } = edit
                && sidecar.and_then(|s| first_value(s, &xmp)).is_none()
                && let Some(v) = first_value(raw, &all)
            {
                return FieldPlan::blocked(format!(
                    "the RAW file itself holds {} {v:?}; a sidecar can override it but not remove it",
                    edit.field()
                ));
            }
            notes.push("written to the XMP sidecar; the RAW file is not modified".to_string());
            let before = sidecar
                .and_then(|s| first_value(s, &xmp))
                .or_else(|| first_value(raw, &all));
            (*sidecar, xmp, before)
        }
    };
    let has = |tag: &str| written.is_some_and(|s| s.contains(read_key(tag)));
    let mut ops = Vec::new();
    let mut expect = Vec::new();
    let after = match edit {
        TagEdit::Set { values, .. } => {
            let mut unchanged = true;
            for (i, tag) in places.iter().enumerate() {
                if i > 0 && !has(tag) {
                    continue;
                }
                let now = written.and_then(|s| s.list(read_key(tag)));
                unchanged &= now.is_some_and(|n| same_values(values, &n));
                ops.push(TagOp::Set {
                    tag: (*tag).into(),
                    values: values.clone(),
                });
                expect.push(Expect::Matches {
                    tag: read_key(tag).into(),
                    values: values.clone(),
                });
            }
            if unchanged {
                ops.clear();
            }
            Some(values.clone())
        }
        TagEdit::Clear { .. } => {
            for tag in places.iter().filter(|t| has(t)) {
                ops.push(TagOp::Delete { tag: (*tag).into() });
                expect.push(Expect::Absent {
                    tag: read_key(tag).into(),
                });
            }
            None
        }
    };
    if ops.is_empty() {
        return FieldPlan {
            status: EntryStatus::NoChange,
            change: None,
            ops,
            expect: vec![],
            notes: vec![],
        };
    }
    if ops.iter().any(|o| o.tag().starts_with("IPTC:"))
        && written.is_some_and(|s| s.contains(iptc::DIGEST))
    {
        ops.push(TagOp::UpdateIptcDigest);
        expect.push(Expect::IptcDigestCurrent);
    }
    let kind = match (&before, &after) {
        (None, Some(_)) => ChangeKind::Add,
        (Some(_), None) => ChangeKind::Remove,
        _ => ChangeKind::Modify,
    };
    FieldPlan {
        status: EntryStatus::Ready,
        change: Some(FieldChange {
            field: edit.field().into(),
            before,
            after,
            kind,
        }),
        ops,
        expect,
        notes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn s(v: serde_json::Value) -> Snapshot {
        Snapshot::from_json(&v)
    }

    fn set(tags: &[&str], v: &str) -> TagEdit {
        TagEdit::Set {
            tags: tags.iter().map(|t| (*t).to_string()).collect(),
            values: vec![v.into()],
        }
    }

    #[test]
    fn never_written_tags_are_refused() {
        for bad in [
            "System:FileName",
            "FileName",
            "Directory",
            "File:FileModifyDate",
            "FileCreateDate",
            "Composite:GPSPosition",
            "MakerNotes:SerialNumber",
            "Nikon:MakerNotes",
            "ICC_Profile",
            "IFD1:ThumbnailImage",
            "Geotag",
            "all",
            "EXIF:all",
            "XMP:*",
        ] {
            assert!(check_writable(bad).is_err(), "{bad} was allowed");
        }
        for ok in [
            "IFD0:Artist",
            "IFD0:Orientation",
            "IFD0:Model",
            "ExifIFD:SerialNumber",
            "ExifIFD:FNumber",
            "GPS:all",
            "XMP-dc:Creator",
        ] {
            assert!(check_writable(ok).is_ok(), "{ok} was refused");
        }
        let e = set(&["File:FileModifyDate"], "2026:01:01 00:00:00");
        assert!(plan_target(&Target::Embedded(&s(json!({}))), &e).status != EntryStatus::Ready);
        assert!(
            set(&["Model"], "x").validate().is_err(),
            "a tag without its group"
        );
    }

    #[test]
    fn a_typed_number_matches_its_reading_with_a_unit() {
        assert!(same_value("50", "50.0 mm"));
        assert!(same_value("2.8", "2.8"));
        assert!(same_value("+0.7", "+0.7"));
        assert!(same_value("1/250", "1/250"));
        assert!(same_value("Manual", "Manual"));
        assert!(!same_value("50", "35.0 mm"));
        assert!(!same_value("2026", "2026:01:01 10:00:00"));
        assert!(!same_value("Manual", "Auto"));
        assert!(!same_value("0.004", "1/250"));
    }

    #[test]
    fn first_location_always_others_only_where_present() {
        let snap = s(json!({"XMP-dc:Description": "old", "File:ImageDataHash": "h"}));
        let e = set(
            &[
                "XMP-dc:Description",
                "IFD0:ImageDescription",
                "IPTC:Caption-Abstract",
            ],
            "new",
        );
        let p = plan_target(&Target::Embedded(&snap), &e);
        assert_eq!(p.status, EntryStatus::Ready);
        assert_eq!(
            p.ops,
            vec![TagOp::Set {
                tag: "XMP-dc:Description".into(),
                values: vec!["new".into()]
            }]
        );
        let c = p.change.unwrap();
        assert_eq!(
            (c.field.as_str(), c.kind),
            ("XMP-dc:Description", ChangeKind::Modify)
        );
        assert_eq!(c.before, Some(vec!["old".to_string()]));

        // a file that only has the second location: the first is added, the second kept in step
        let snap = s(json!({"IFD0:ImageDescription": "old"}));
        let p = plan_target(&Target::Embedded(&snap), &e);
        assert_eq!(p.ops.len(), 2);
        assert_eq!(p.change.unwrap().before, Some(vec!["old".to_string()]));
    }

    #[test]
    fn the_same_value_is_no_change_and_clear_removes_every_location() {
        let snap = s(json!({"ExifIFD:FocalLength": "50.0 mm"}));
        let p = plan_target(
            &Target::Embedded(&snap),
            &set(&["ExifIFD:FocalLength"], "50"),
        );
        assert_eq!(p.status, EntryStatus::NoChange);

        let snap = s(json!({"IFD0:Model": "Z 8", "XMP-tiff:Model": "Z 8"}));
        let clear = TagEdit::Clear {
            tags: vec!["IFD0:Model".into(), "XMP-tiff:Model".into()],
        };
        let p = plan_target(&Target::Embedded(&snap), &clear);
        assert_eq!(p.ops.len(), 2);
        assert!(p.expect.iter().all(|e| matches!(e, Expect::Absent { .. })));
        assert_eq!(p.change.unwrap().kind, ChangeKind::Remove);
        let none = plan_target(&Target::Embedded(&s(json!({}))), &clear);
        assert_eq!(none.status, EntryStatus::NoChange);
    }

    #[test]
    fn iptc_writes_update_an_existing_digest() {
        let snap = s(json!({"IPTC:City": "Kyoto", "Photoshop:IPTCDigest": "x"}));
        let p = plan_target(&Target::Embedded(&snap), &set(&["IPTC:City"], "Osaka"));
        assert!(p.ops.contains(&TagOp::UpdateIptcDigest));
        assert!(p.expect.contains(&Expect::IptcDigestCurrent));
    }

    #[test]
    fn a_raw_gets_xmp_tags_in_its_sidecar_only() {
        let raw = s(json!({"IFD0:Model": "NIKON Z 8"}));
        let t = Target::Sidecar {
            raw: &raw,
            sidecar: None,
        };
        let p = plan_target(&t, &set(&["IFD0:Model"], "Z 9"));
        assert!(matches!(p.status, EntryStatus::Unsupported(_)));

        let p = plan_target(&t, &set(&["XMP-dc:Title", "IPTC:ObjectName"], "Kyoto"));
        assert_eq!(p.status, EntryStatus::Ready);
        assert_eq!(p.ops.len(), 1);
        assert_eq!(p.ops[0].tag(), "XMP-dc:Title");

        let raw = s(json!({"XMP-dc:Title": "in the RAW"}));
        let t = Target::Sidecar {
            raw: &raw,
            sidecar: None,
        };
        let clear = TagEdit::Clear {
            tags: vec!["XMP-dc:Title".into()],
        };
        assert!(matches!(
            plan_target(&t, &clear).status,
            EntryStatus::Blocked(_)
        ));
    }

    #[test]
    fn list_values_are_written_as_a_list() {
        let snap = s(json!({"XMP-dc:Subject": ["a", "b"]}));
        let e = TagEdit::Set {
            tags: vec!["XMP-dc:Subject".into()],
            values: vec!["kyoto".into(), "street".into()],
        };
        let p = plan_target(&Target::Embedded(&snap), &e);
        assert_eq!(p.status, EntryStatus::Ready);
        assert_eq!(
            p.expect,
            vec![Expect::Matches {
                tag: "XMP-dc:Subject".into(),
                values: vec!["kyoto".into(), "street".into()]
            }]
        );
    }
}
