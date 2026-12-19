// SPDX-License-Identifier: GPL-3.0-or-later
//! File-system times (DECISIONS D-19): the modified and created times Windows keeps for a file.
//! MoriMeta sets them itself, with the content it commits, never through ExifTool's file-system
//! tags (SECURITY_MODEL §4.3). A RAW file is never changed, its times included.

use chrono::{FixedOffset, NaiveDateTime, TimeDelta};
use serde::{Deserialize, Serialize};

use crate::capture;
use crate::plan::{ChangeKind, EntryStatus, FieldChange, FieldPlan, FileTime, TagOp, Target};
use crate::time::{format_local, format_offset, parse_local, parse_offset};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
pub enum FileTimeTo {
    /// `YYYY:MM:DD HH:MM:SS±HH:MM`.
    At { time: String },
    /// Each file's capture time; `zone` (`±HH:MM`) for a capture time stored without one.
    Capture { zone: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FileTimeEdit {
    pub which: FileTime,
    pub to: FileTimeTo,
}

/// `YYYY:MM:DD HH:MM:SS±HH:MM`.
fn parse_zoned(s: &str) -> Option<(NaiveDateTime, FixedOffset)> {
    let (local, zone) = (s.get(..19)?, s.get(19..)?);
    Some((parse_local(local)?, parse_offset(zone)?))
}

impl FileTimeEdit {
    /// The field's name in Preview and History (the Library columns of the same name).
    pub fn field(&self) -> &'static str {
        match self.which {
            FileTime::Modified => "file_modified",
            FileTime::Created => "file_created",
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        match &self.to {
            FileTimeTo::At { time } => parse_zoned(time)
                .map(|_| ())
                .ok_or_else(|| format!("{time:?}: use YYYY:MM:DD HH:MM:SS±HH:MM")),
            FileTimeTo::Capture { zone } => parse_offset(zone)
                .map(|_| ())
                .ok_or_else(|| format!("{zone:?}: use ±HH:MM")),
        }
    }
}

/// 100-ns intervals from 1601-01-01 (FILETIME) to 1970-01-01.
const UNIX_IN_FILETIME: i64 = 116_444_736_000_000_000;

/// A wall-clock time at an offset as a Windows FILETIME (100 ns since 1601, UTC).
pub fn filetime(local: NaiveDateTime, offset: FixedOffset) -> Option<u64> {
    let utc = (local - TimeDelta::seconds(i64::from(offset.local_minus_utc()))).and_utc();
    let ticks = utc
        .timestamp()
        .checked_mul(10_000_000)?
        .checked_add(i64::from(utc.timestamp_subsec_nanos() / 100))?
        .checked_add(UNIX_IN_FILETIME)?;
    u64::try_from(ticks).ok()
}

/// One time of the file that is written; `now` is that time as the file system reports it.
pub fn plan_target(t: &Target, edit: &FileTimeEdit, now: Option<u64>) -> FieldPlan {
    let Target::Embedded(s) = t else {
        return FieldPlan {
            status: EntryStatus::Unsupported(
                "the RAW file is never changed, its file times included".into(),
            ),
            change: None,
            ops: vec![],
            expect: vec![],
            notes: vec![],
        };
    };
    if let Err(why) = edit.validate() {
        return FieldPlan::blocked(why);
    }
    let Some(from) = now else {
        return FieldPlan::blocked("the file's times cannot be read".into());
    };
    let (local, offset) = match &edit.to {
        FileTimeTo::At { time } => match parse_zoned(time) {
            Some(z) => z,
            None => return FieldPlan::blocked(format!("{time:?} is not a time")),
        },
        FileTimeTo::Capture { zone } => match capture::read(s) {
            Ok(Some(c)) => {
                let nanos = c.subsec.as_ref().map_or(0, |x| x.as_nanos());
                let local = c.local + TimeDelta::nanoseconds(i64::from(nanos));
                match c.offset.or_else(|| parse_offset(zone)) {
                    Some(o) => (local, o),
                    None => return FieldPlan::blocked(format!("{zone:?} is not a time zone")),
                }
            }
            Ok(None) => return FieldPlan::blocked("the file has no capture time".into()),
            Err(why) => return FieldPlan::blocked(why),
        },
    };
    let Some(to) = filetime(local, offset) else {
        return FieldPlan::blocked("the time is outside what a file can hold".into());
    };
    if to == from {
        return FieldPlan {
            status: EntryStatus::NoChange,
            change: None,
            ops: vec![],
            expect: vec![],
            notes: vec![],
        };
    }
    let before = s.text(
        TagOp::FileTime {
            which: edit.which,
            to,
            from,
        }
        .tag(),
    );
    FieldPlan {
        status: EntryStatus::Ready,
        change: Some(FieldChange {
            field: edit.field().into(),
            before: before.map(|b| vec![b]),
            after: Some(vec![format!(
                "{}{}",
                format_local(local),
                format_offset(offset)
            )]),
            kind: ChangeKind::Modify,
        }),
        ops: vec![TagOp::FileTime {
            which: edit.which,
            to,
            from,
        }],
        expect: vec![],
        notes: vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::snapshot::Snapshot;
    use crate::time::ymd_hms;
    use serde_json::json;

    fn at(which: FileTime, time: &str) -> FileTimeEdit {
        FileTimeEdit {
            which,
            to: FileTimeTo::At { time: time.into() },
        }
    }

    #[test]
    fn filetime_counts_100ns_from_1601_utc() {
        let east8 = FixedOffset::east_opt(8 * 3600).unwrap();
        // 1970-01-01 00:00:00 UTC
        assert_eq!(
            filetime(ymd_hms(1970, 1, 1, 8, 0, 0), east8),
            Some(116_444_736_000_000_000)
        );
        // 2026-08-11 18:51:42+08:00 = 2026-08-11 10:51:42 UTC = unix 1786445502
        assert_eq!(
            filetime(ymd_hms(2026, 8, 11, 18, 51, 42), east8),
            Some(1_786_445_502 * 10_000_000 + 116_444_736_000_000_000)
        );
    }

    #[test]
    fn a_typed_time_sets_the_time_and_the_same_time_is_no_change() {
        let snap =
            Snapshot::from_json(&json!({"System:FileModifyDate": "2026:12:03 15:15:29+08:00"}));
        let e = at(FileTime::Modified, "2026:08:11 18:51:42+08:00");
        let to = filetime(
            ymd_hms(2026, 8, 11, 18, 51, 42),
            FixedOffset::east_opt(8 * 3600).unwrap(),
        )
        .unwrap();
        let p = plan_target(&Target::Embedded(&snap), &e, Some(1));
        assert_eq!(p.status, EntryStatus::Ready);
        assert_eq!(
            p.ops,
            vec![TagOp::FileTime {
                which: FileTime::Modified,
                to,
                from: 1
            }]
        );
        let c = p.change.unwrap();
        assert_eq!(c.field, "file_modified");
        assert_eq!(
            c.before,
            Some(vec!["2026:12:03 15:15:29+08:00".to_string()])
        );
        assert_eq!(c.after, Some(vec!["2026:08:11 18:51:42+08:00".to_string()]));
        let same = plan_target(&Target::Embedded(&snap), &e, Some(to));
        assert_eq!(same.status, EntryStatus::NoChange);
        assert!(
            at(FileTime::Created, "2026:08:11 18:51:42")
                .validate()
                .is_err()
        );
    }

    #[test]
    fn capture_time_uses_its_own_offset_or_the_zone_given() {
        let with = Snapshot::from_json(&json!({
            "ExifIFD:DateTimeOriginal": "2026:08:11 18:51:42",
            "ExifIFD:OffsetTimeOriginal": "+09:00"
        }));
        let without =
            Snapshot::from_json(&json!({"ExifIFD:DateTimeOriginal": "2026:08:11 18:51:42"}));
        let e = FileTimeEdit {
            which: FileTime::Created,
            to: FileTimeTo::Capture {
                zone: "+08:00".into(),
            },
        };
        let op = |s: &Snapshot| plan_target(&Target::Embedded(s), &e, Some(1)).ops;
        let tokyo = filetime(
            ymd_hms(2026, 8, 11, 18, 51, 42),
            FixedOffset::east_opt(9 * 3600).unwrap(),
        )
        .unwrap();
        assert!(matches!(op(&with)[0], TagOp::FileTime { to, .. } if to == tokyo));
        assert!(
            matches!(op(&without)[0], TagOp::FileTime { to, .. } if to == tokyo + 3600 * 10_000_000)
        );
        let none = Snapshot::from_json(&json!({}));
        assert!(matches!(
            plan_target(&Target::Embedded(&none), &e, Some(1)).status,
            EntryStatus::Blocked(_)
        ));
    }

    #[test]
    fn a_raw_keeps_its_times() {
        let raw = Snapshot::from_json(&json!({}));
        let t = Target::Sidecar {
            raw: &raw,
            sidecar: None,
        };
        let p = plan_target(
            &t,
            &at(FileTime::Modified, "2026:08:11 18:51:42+08:00"),
            Some(1),
        );
        assert!(matches!(p.status, EntryStatus::Unsupported(_)));
    }
}
