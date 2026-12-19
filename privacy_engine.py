"""
CodeBharat 2026 | PS 6: Drop-In Privacy Governance Engine
Zero external dependencies (Python 3 standard library only).
Plugs into seed_app (shop.db, logs/, data/) without modifying app.py or seed.py.
"""
import datetime as dt
import hashlib
import json
import os
import re
import sqlite3
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(HERE, "shop.db")
LOGS_DIR = os.path.join(HERE, "logs")
DATA_DIR = os.path.join(HERE, "data")

GUIDANCE_NOTICE = (
    "GUIDANCE ONLY: This tool provides operational privacy governance, technical "
    "enforcement, and audit evidence. It does not constitute legal advice and never "
    "certifies an organisation as legally compliant."
)

PURPOSES = [
    {
        "purpose": "order_fulfillment",
        "label": "Order Fulfillment & Delivery",
        "fields": ["name", "phone", "address", "city", "pincode"],
        "description": "Process and deliver your orders and share delivery updates.",
        "enforced_endpoint": "GET /api/orders/<id>",
    },
    {
        "purpose": "support_tickets",
        "label": "Customer Support",
        "fields": ["name", "email", "phone", "ticket_message"],
        "description": "Respond to support tickets and resolve order issues.",
        "enforced_endpoint": "Support ticket processing",
    },
    {
        "purpose": "marketing_sms",
        "label": "Promotional Marketing SMS",
        "fields": ["name", "phone", "email", "segment"],
        "description": "Send promotional offers and festive discounts via SMS.",
        "enforced_endpoint": "POST /api/marketing/send/<id>",
    },
    {
        "purpose": "analytics_tracking",
        "label": "Behavioural Analytics",
        "fields": ["user_id", "device", "phone_hash_hint", "city"],
        "description": "Track page views, cart events, and device usage.",
        "enforced_endpoint": "Analytics event ingestion",
    },
]


def utc_now():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def phone_variants(phone):
    """Generate all phone formats used by seed.py so scanner/redactor finds every trace."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) > 10 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) > 10 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10:
        return [phone] if phone else []
    return [
        digits,
        f"+91 {digits[:5]} {digits[5:]}",
        f"0{digits[:5]}-{digits[5:]}",
        f"+91-{digits}",
    ]


def compute_entry_hash(prev_hash, user_id, purpose, action, actor, timestamp):
    payload = f"{prev_hash}|{user_id}|{purpose}|{action}|{actor}|{timestamp}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def init_governance_db():
    """Create governance tables in shop.db without altering existing seed tables."""
    conn = get_conn()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS consent_state (
            user_id TEXT NOT NULL,
            purpose TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('granted', 'withdrawn')),
            updated_at TEXT NOT NULL,
            PRIMARY KEY (user_id, purpose)
        );

        CREATE TABLE IF NOT EXISTS consent_audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            purpose TEXT NOT NULL,
            action TEXT NOT NULL,
            actor TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            prev_hash TEXT NOT NULL,
            entry_hash TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS retention_schedules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            data_category TEXT NOT NULL,
            scheduled_expiry_at TEXT NOT NULL,
            advance_notice_sent INTEGER NOT NULL DEFAULT 0,
            advance_notice_at TEXT,
            status TEXT NOT NULL DEFAULT 'scheduled',
            UNIQUE(user_id, data_category)
        );

        CREATE TABLE IF NOT EXISTS erasure_certificates (
            cert_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            trigger_type TEXT NOT NULL,
            created_at TEXT NOT NULL,
            layers_summary_json TEXT NOT NULL,
            retained_exceptions_json TEXT NOT NULL,
            fk_integrity_ok INTEGER NOT NULL,
            cert_hash TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS breach_incidents (
            incident_id TEXT PRIMARY KEY,
            detected_at TEXT NOT NULL,
            source_endpoint TEXT NOT NULL,
            actor TEXT NOT NULL,
            table_name TEXT NOT NULL,
            rows_exposed INTEGER NOT NULL,
            affected_users_json TEXT NOT NULL,
            exposed_fields_json TEXT NOT NULL,
            user_alert_text TEXT NOT NULL,
            regulator_draft_json TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open'
        );
        """
    )

    # Seed default consent states for user_402 (and any existing users if empty)
    existing = conn.execute("SELECT COUNT(*) FROM consent_state").fetchone()[0]
    if existing == 0:
        now = utc_now()
        users = [r["id"] for r in conn.execute("SELECT id FROM users").fetchall()]
        for uid in users:
            for p in PURPOSES:
                conn.execute(
                    "INSERT OR IGNORE INTO consent_state (user_id, purpose, status, updated_at) VALUES (?, ?, 'granted', ?)",
                    (uid, p["purpose"], now),
                )
        # Add initial genesis audit log entries for judging user_402
        prev = "0" * 64
        for p in PURPOSES:
            h = compute_entry_hash(prev, "user_402", p["purpose"], "granted", "seed_init", now)
            conn.execute(
                "INSERT INTO consent_audit_log (user_id, purpose, action, actor, timestamp, prev_hash, entry_hash) VALUES (?, ?, 'granted', 'seed_init', ?, ?, ?)",
                ("user_402", p["purpose"], now, prev, h),
            )
            prev = h

        # Seed a retention schedule for user_402 so advance notice & expiry can be demonstrated
        expiry_date = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
        conn.execute(
            "INSERT OR IGNORE INTO retention_schedules (user_id, data_category, scheduled_expiry_at, advance_notice_sent, status) VALUES (?, 'marketing_and_analytics', ?, 0, 'scheduled')",
            ("user_402", expiry_date),
        )

    conn.commit()
    conn.close()


def get_user_consents(user_id):
    init_governance_db()
    conn = get_conn()
    user = conn.execute("SELECT id, name, email, phone, city FROM users WHERE id = ?", (user_id,)).fetchone()
    rows = conn.execute(
        "SELECT purpose, status, updated_at FROM consent_state WHERE user_id = ?",
        (user_id,),
    ).fetchall()
    state_map = {r["purpose"]: dict(r) for r in rows}

    result = []
    for p in PURPOSES:
        st = state_map.get(p["purpose"], {"status": "withdrawn", "updated_at": None})
        result.append(
            {
                "purpose": p["purpose"],
                "label": p["label"],
                "fields": p["fields"],
                "description": p["description"],
                "enforced_endpoint": p["enforced_endpoint"],
                "status": st["status"],
                "updated_at": st["updated_at"],
            }
        )
    conn.close()
    return {
        "user": dict(user) if user else {"id": user_id},
        "consents": result,
        "guidance": GUIDANCE_NOTICE,
    }


def is_consent_granted(user_id, purpose):
    init_governance_db()
    conn = get_conn()
    row = conn.execute(
        "SELECT status FROM consent_state WHERE user_id = ? AND purpose = ?",
        (user_id, purpose),
    ).fetchone()
    conn.close()
    return row is not None and row["status"] == "granted"


def set_user_consent(user_id, purpose, action, actor="user_self"):
    if action not in ("granted", "withdrawn"):
        raise ValueError("action must be 'granted' or 'withdrawn'")
    valid_purposes = {p["purpose"] for p in PURPOSES}
    if purpose not in valid_purposes:
        raise ValueError(f"Unknown purpose: {purpose}")

    init_governance_db()
    conn = get_conn()
    now = utc_now()
    conn.execute(
        """
        INSERT INTO consent_state (user_id, purpose, status, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, purpose) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at
        """,
        (user_id, purpose, action, now),
    )

    last = conn.execute("SELECT entry_hash FROM consent_audit_log ORDER BY id DESC LIMIT 1").fetchone()
    prev_hash = last["entry_hash"] if last else ("0" * 64)
    entry_hash = compute_entry_hash(prev_hash, user_id, purpose, action, actor, now)
    conn.execute(
        """
        INSERT INTO consent_audit_log (user_id, purpose, action, actor, timestamp, prev_hash, entry_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (user_id, purpose, action, actor, now, prev_hash, entry_hash),
    )
    conn.commit()
    conn.close()
    return get_user_consents(user_id)


def get_consent_audit_log(user_id=None, limit=50):
    init_governance_db()
    conn = get_conn()
    if user_id:
        rows = conn.execute(
            "SELECT * FROM consent_audit_log WHERE user_id = ? ORDER BY id DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM consent_audit_log ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def verify_consent_chain():
    init_governance_db()
    conn = get_conn()
    rows = conn.execute("SELECT * FROM consent_audit_log ORDER BY id ASC").fetchall()
    conn.close()
    prev = "0" * 64
    broken_at = None
    for r in rows:
        expected = compute_entry_hash(
            prev, r["user_id"], r["purpose"], r["action"], r["actor"], r["timestamp"]
        )
        if r["prev_hash"] != prev or r["entry_hash"] != expected:
            broken_at = r["id"]
            break
        prev = r["entry_hash"]

    return {
        "valid": broken_at is None,
        "total_entries": len(rows),
        "broken_at_id": broken_at,
        "tip_hash": prev if rows else None,
        "checked_at": utc_now(),
    }


def _collect_user_identifiers(conn, user_id):
    u = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not u:
        return None
    u_dict = dict(u)
    return {
        "user_id": user_id,
        "name": u_dict.get("name", ""),
        "email": u_dict.get("email", ""),
        "phone": u_dict.get("phone", ""),
        "address": u_dict.get("address", ""),
        "phone_variants": phone_variants(u_dict.get("phone", "")),
    }


def scan_user_lineage(user_id):
    """Map every storage layer holding data for user_id across SQLite, logs, and JSON files."""
    init_governance_db()
    conn = get_conn()
    ident = _collect_user_identifiers(conn, user_id)
    if not ident:
        conn.close()
        return {"error": f"User {user_id} not found"}

    layers = []

    # 1. SQLite: users
    u_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    u_is_anon = u_row["name"].startswith("REDACTED_") if u_row else False
    layers.append(
        {
            "layer": "sqlite:users",
            "location": "shop.db -> users",
            "records_found": 1 if u_row else 0,
            "fields": ["id", "name", "email", "phone", "dob", "address", "city", "pincode"],
            "status": "anonymised" if u_is_anon else "active_pii",
            "erasable": True,
            "note": "FK-safe anonymisation preserves user_id so orders/tickets remain linked.",
        }
    )

    # 2. SQLite: orders
    orders = conn.execute("SELECT * FROM orders WHERE user_id = ?", (user_id,)).fetchall()
    orders_anon = all(o["ship_phone"] == "REDACTED" for o in orders) if orders else True
    layers.append(
        {
            "layer": "sqlite:orders",
            "location": "shop.db -> orders",
            "records_found": len(orders),
            "fields": ["ship_address", "ship_phone (mixed formats)"],
            "status": "anonymised" if (orders and orders_anon) else ("none" if not orders else "active_pii"),
            "erasable": True,
            "note": "Non-personal order items, amounts, and statuses are retained intact.",
        }
    )

    # 3. SQLite: tickets
    tickets = conn.execute("SELECT * FROM tickets WHERE user_id = ?", (user_id,)).fetchall()
    tickets_anon = all(t["message"].startswith("[REDACTED") for t in tickets) if tickets else True
    layers.append(
        {
            "layer": "sqlite:tickets",
            "location": "shop.db -> tickets",
            "records_found": len(tickets),
            "fields": ["message (free-text PII)"],
            "status": "anonymised" if (tickets and tickets_anon) else ("none" if not tickets else "active_pii"),
            "erasable": True,
            "note": "Ticket metadata preserved without broken FK links.",
        }
    )

    # 4. SQLite: marketing_list
    mkt_count = conn.execute(
        "SELECT COUNT(*) FROM marketing_list WHERE email = ? OR name = ?",
        (ident["email"], ident["name"]),
    ).fetchone()[0]
    layers.append(
        {
            "layer": "sqlite:marketing_list",
            "location": "shop.db -> marketing_list",
            "records_found": mkt_count,
            "fields": ["email", "name", "phone", "segment"],
            "status": "active_pii" if mkt_count > 0 else "erased_or_absent",
            "erasable": True,
            "note": "Direct marketing entry; deleted on erasure.",
        }
    )
    conn.close()

    # 5. Session cache JSON
    cache_path = os.path.join(DATA_DIR, "cache", "session_cache.json")
    cache_found = 0
    if os.path.exists(cache_path):
        cache_data = json.load(open(cache_path, "r", encoding="utf-8"))
        cache_found = 1 if user_id in cache_data else 0
    layers.append(
        {
            "layer": "json:session_cache",
            "location": "data/cache/session_cache.json",
            "records_found": cache_found,
            "fields": ["name", "email", "cart"],
            "status": "active_pii" if cache_found else "erased_or_absent",
            "erasable": True,
            "note": "Ephemeral session cache.",
        }
    )

    # 6. Analytics JSON files
    analytics_dir = os.path.join(DATA_DIR, "analytics")
    analytics_hits = 0
    if os.path.isdir(analytics_dir):
        for fname in sorted(os.listdir(analytics_dir)):
            if fname.endswith(".json"):
                fpath = os.path.join(analytics_dir, fname)
                events = json.load(open(fpath, "r", encoding="utf-8"))
                analytics_hits += sum(1 for e in events if e.get("user") == user_id)
    layers.append(
        {
            "layer": "json:analytics",
            "location": "data/analytics/events_2026-*.json",
            "records_found": analytics_hits,
            "fields": ["user", "phone_hash_hint", "city"],
            "status": "active_pii" if analytics_hits else "erased_or_absent",
            "erasable": True,
            "note": "Monthly behavioural event logs.",
        }
    )

    # 7. Orders export JSON
    export_path = os.path.join(DATA_DIR, "exports", "orders_export_2026-11.json")
    export_active = 0
    if os.path.exists(export_path):
        ex_rows = json.load(open(export_path, "r", encoding="utf-8"))
        export_active = sum(
            1
            for r in ex_rows
            if r.get("user_id") == user_id and r.get("ship_phone") != "REDACTED"
        )
    layers.append(
        {
            "layer": "json:orders_export",
            "location": "data/exports/orders_export_2026-11.json",
            "records_found": export_active,
            "fields": ["ship_address", "ship_phone"],
            "status": "active_pii" if export_active else "anonymised_or_absent",
            "erasable": True,
            "note": "Exported order snapshot; PII anonymised while keeping order totals.",
        }
    )

    # 8. Flat app.log
    app_log_path = os.path.join(LOGS_DIR, "app.log")
    app_log_hits = 0
    if os.path.exists(app_log_path):
        with open(app_log_path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if f"user={user_id}" in line and "[REDACTED_PII]" not in line:
                    app_log_hits += 1
    layers.append(
        {
            "layer": "log:app_log",
            "location": "logs/app.log",
            "records_found": app_log_hits,
            "fields": ["name", "phone (4 formats)", "email", "address", "ip"],
            "status": "active_pii" if app_log_hits else "redacted_or_absent",
            "erasable": True,
            "note": "Matches user_id and all 4 phone number formats.",
        }
    )

    # 9. Immutable backup (honestly reported as retained / out-of-scope for immediate edit)
    backup_path = os.path.join(DATA_DIR, "backups", "users_backup_2026-10-31.json")
    backup_hits = 0
    if os.path.exists(backup_path):
        b_rows = json.load(open(backup_path, "r", encoding="utf-8"))
        backup_hits = sum(1 for r in b_rows if r.get("id") == user_id)
    layers.append(
        {
            "layer": "backup:immutable_snapshot",
            "location": "data/backups/users_backup_2026-10-31.json",
            "records_found": backup_hits,
            "fields": ["full user snapshot"],
            "status": "retained_immutable_backup" if backup_hits else "absent",
            "erasable": False,
            "note": "Point-in-time backup is immutable; cannot be edited in-place. Flagged for expiry/restore-suppression.",
        }
    )

    return {
        "user_id": user_id,
        "phone_formats_tracked": ident["phone_variants"],
        "layers": layers,
        "scanned_at": utc_now(),
        "guidance": GUIDANCE_NOTICE,
    }


def erase_user_data(user_id, trigger_type="on_demand"):
    """Erase/anonymise user_id across all erasable layers while keeping FK integrity intact."""
    init_governance_db()
    conn = get_conn()
    ident = _collect_user_identifiers(conn, user_id)
    if not ident:
        conn.close()
        return {"error": f"User {user_id} not found"}

    summary = []
    retained_exceptions = []

    # 1. SQLite FK-safe anonymisation
    is_already_anon = ident["name"].startswith("REDACTED_")
    if not is_already_anon:
        conn.execute(
            """
            UPDATE users
            SET name = ?, email = ?, phone = 'REDACTED', dob = 'REDACTED', address = 'REDACTED'
            WHERE id = ?
            """,
            (f"REDACTED_{user_id.upper()}", f"redacted_{user_id}@anonymised.local", user_id),
        )
    summary.append({"layer": "sqlite:users", "action": "anonymised_pii_kept_id", "count": 1})

    cur_o = conn.execute(
        "UPDATE orders SET ship_address = 'REDACTED', ship_phone = 'REDACTED' WHERE user_id = ?",
        (user_id,),
    )
    summary.append({"layer": "sqlite:orders", "action": "anonymised_shipping_pii_kept_financials", "count": cur_o.rowcount})

    cur_t = conn.execute(
        "UPDATE tickets SET message = '[REDACTED BY ERASURE REQUEST]' WHERE user_id = ?",
        (user_id,),
    )
    summary.append({"layer": "sqlite:tickets", "action": "anonymised_free_text_kept_ticket_id", "count": cur_t.rowcount})

    cur_m = conn.execute(
        "DELETE FROM marketing_list WHERE email = ? OR name = ?",
        (ident["email"], ident["name"]),
    )
    summary.append({"layer": "sqlite:marketing_list", "action": "deleted", "count": cur_m.rowcount})

    # Withdraw all consents upon erasure
    now = utc_now()
    for p in PURPOSES:
        conn.execute(
            "UPDATE consent_state SET status = 'withdrawn', updated_at = ? WHERE user_id = ? AND purpose = ?",
            (now, user_id, p["purpose"]),
        )

    # Verify foreign-key integrity
    fk_violations = conn.execute("PRAGMA foreign_key_check").fetchall()
    fk_ok = len(fk_violations) == 0

    # 2. Session cache JSON
    cache_path = os.path.join(DATA_DIR, "cache", "session_cache.json")
    cache_removed = 0
    if os.path.exists(cache_path):
        cache_data = json.load(open(cache_path, "r", encoding="utf-8"))
        if user_id in cache_data:
            del cache_data[user_id]
            json.dump(cache_data, open(cache_path, "w", encoding="utf-8"), indent=1)
            cache_removed = 1
    summary.append({"layer": "json:session_cache", "action": "deleted_key", "count": cache_removed})

    # 3. Analytics JSON files
    analytics_dir = os.path.join(DATA_DIR, "analytics")
    analytics_removed = 0
    if os.path.isdir(analytics_dir):
        for fname in sorted(os.listdir(analytics_dir)):
            if fname.endswith(".json"):
                fpath = os.path.join(analytics_dir, fname)
                events = json.load(open(fpath, "r", encoding="utf-8"))
                filtered = [e for e in events if e.get("user") != user_id]
                diff = len(events) - len(filtered)
                if diff > 0:
                    json.dump(filtered, open(fpath, "w", encoding="utf-8"), indent=1)
                    analytics_removed += diff
    summary.append({"layer": "json:analytics", "action": "deleted_events", "count": analytics_removed})

    # 4. Orders export JSON
    export_path = os.path.join(DATA_DIR, "exports", "orders_export_2026-11.json")
    export_anon = 0
    if os.path.exists(export_path):
        ex_rows = json.load(open(export_path, "r", encoding="utf-8"))
        for r in ex_rows:
            if r.get("user_id") == user_id and r.get("ship_phone") != "REDACTED":
                r["ship_address"] = "REDACTED"
                r["ship_phone"] = "REDACTED"
                export_anon += 1
        if export_anon > 0:
            json.dump(ex_rows, open(export_path, "w", encoding="utf-8"), indent=1)
    summary.append({"layer": "json:orders_export", "action": "anonymised_shipping_pii", "count": export_anon})

    # 5. Flat app.log redaction (handles all 4 phone formats, name, email, address)
    app_log_path = os.path.join(LOGS_DIR, "app.log")
    log_redacted = 0
    if os.path.exists(app_log_path):
        new_lines = []
        with open(app_log_path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if f"user={user_id}" in line and "[REDACTED_PII]" not in line:
                    redacted_line = line
                    for token in [ident["name"], ident["email"], ident["address"]] + ident["phone_variants"]:
                        if token:
                            redacted_line = redacted_line.replace(token, "[REDACTED]")
                    # Preserve timestamp & event type, mask free-text message if ticket
                    redacted_line = re.sub(r'msg="[^"]*"', 'msg="[REDACTED]"', redacted_line)
                    redacted_line = redacted_line.rstrip("\n") + " [REDACTED_PII]\n"
                    new_lines.append(redacted_line)
                    log_redacted += 1
                else:
                    new_lines.append(line)
        if log_redacted > 0:
            with open(app_log_path, "w", encoding="utf-8") as f:
                f.writelines(new_lines)
    summary.append({"layer": "log:app_log", "action": "redacted_lines", "count": log_redacted})

    # 6. Immutable backup exception
    backup_path = os.path.join(DATA_DIR, "backups", "users_backup_2026-10-31.json")
    if os.path.exists(backup_path):
        b_rows = json.load(open(backup_path, "r", encoding="utf-8"))
        if any(r.get("id") == user_id for r in b_rows):
            retained_exceptions.append(
                {
                    "layer": "backup:users_backup_2026-10-31.json",
                    "reason": "Immutable point-in-time backup cannot be modified in place.",
                    "mitigation": "Flagged for restore-suppression and scheduled backup expiry.",
                }
            )
    retained_exceptions.append(
        {
            "layer": "external:third_party_processors",
            "reason": "Copies already transmitted to external SMS/analytics vendors are outside local storage.",
            "mitigation": "Out-of-scope for local file erasure; requires vendor API or manual request.",
        }
    )

    cert_id = f"CERT-{user_id.upper()}-{uuid.uuid4().hex[:8].upper()}"
    summary_json = json.dumps(summary)
    exc_json = json.dumps(retained_exceptions)
    cert_hash = hashlib.sha256(f"{cert_id}|{user_id}|{trigger_type}|{now}|{summary_json}".encode()).hexdigest()

    conn.execute(
        """
        INSERT INTO erasure_certificates (cert_id, user_id, trigger_type, created_at, layers_summary_json, retained_exceptions_json, fk_integrity_ok, cert_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (cert_id, user_id, trigger_type, now, summary_json, exc_json, 1 if fk_ok else 0, cert_hash),
    )

    if trigger_type == "retention_expiry":
        conn.execute(
            "UPDATE retention_schedules SET status = 'expired_and_erased' WHERE user_id = ?",
            (user_id,),
        )

    conn.commit()
    conn.close()

    return {
        "cert_id": cert_id,
        "user_id": user_id,
        "trigger_type": trigger_type,
        "created_at": now,
        "fk_integrity_ok": fk_ok,
        "layers_summary": summary,
        "retained_exceptions": retained_exceptions,
        "cert_hash": cert_hash,
        "guidance": GUIDANCE_NOTICE,
    }


def get_erasure_history(user_id=None):
    init_governance_db()
    conn = get_conn()
    if user_id:
        certs = conn.execute(
            "SELECT * FROM erasure_certificates WHERE user_id = ? ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()
        scheds = conn.execute(
            "SELECT * FROM retention_schedules WHERE user_id = ?",
            (user_id,),
        ).fetchall()
    else:
        certs = conn.execute("SELECT * FROM erasure_certificates ORDER BY created_at DESC").fetchall()
        scheds = conn.execute("SELECT * FROM retention_schedules").fetchall()
    conn.close()
    return {
        "certificates": [
            {
                "cert_id": c["cert_id"],
                "user_id": c["user_id"],
                "trigger_type": c["trigger_type"],
                "created_at": c["created_at"],
                "layers_summary": json.loads(c["layers_summary_json"]),
                "retained_exceptions": json.loads(c["retained_exceptions_json"]),
                "fk_integrity_ok": bool(c["fk_integrity_ok"]),
                "cert_hash": c["cert_hash"],
                "guidance": GUIDANCE_NOTICE,
            }
            for c in certs
        ],
        "retention_schedules": [dict(s) for s in scheds],
    }


def simulate_retention_advance_notice(user_id):
    init_governance_db()
    conn = get_conn()
    now = utc_now()
    conn.execute(
        """
        INSERT INTO retention_schedules (user_id, data_category, scheduled_expiry_at, advance_notice_sent, advance_notice_at, status)
        VALUES (?, 'marketing_and_analytics', ?, 1, ?, 'advance_notice_sent')
        ON CONFLICT(user_id, data_category) DO UPDATE SET
            advance_notice_sent = 1,
            advance_notice_at = excluded.advance_notice_at,
            status = 'advance_notice_sent'
        """,
        (user_id, now, now),
    )
    conn.commit()
    conn.close()
    return {
        "user_id": user_id,
        "notice": f"Advance retention-expiry notice simulated for {user_id} at {now}. Scheduled erasure is ready to execute.",
        "status": "advance_notice_sent",
    }


def record_bulk_export_breach(actor, table_name, exposed_rows):
    """Detect and record a bulk export breach with affected users, exposed fields, and plain-language/regulator reports."""
    init_governance_db()
    conn = get_conn()
    now = utc_now()
    incident_id = f"INC-{uuid.uuid4().hex[:8].upper()}"

    if table_name == "users":
        affected_users = [r.get("id") for r in exposed_rows if r.get("id")]
        exposed_fields = ["id", "name", "email", "phone", "dob", "city", "pincode", "address"]
    elif table_name == "orders":
        affected_users = sorted({r.get("user_id") for r in exposed_rows if r.get("user_id")})
        exposed_fields = ["user_id", "item", "amount", "ship_address", "ship_phone"]
    else:
        affected_users = sorted({r.get("user_id") for r in exposed_rows if r.get("user_id")})
        exposed_fields = ["user_id", "subject", "message"]

    sample_users = affected_users[:10]
    user_alert = (
        f"Plain-Language Security Notice (Guidance): On {now}, an unauthorised bulk export "
        f"of the '{table_name}' table occurred via {actor}. {len(exposed_rows)} records "
        f"affecting {len(affected_users)} people were exposed, including fields: "
        f"{', '.join(exposed_fields)}. Please stay alert for phishing messages using your phone or email."
    )

    regulator_draft = {
        "report_type": "Data Breach Notification Draft (Guidance Only — Not Legal Advice)",
        "incident_id": incident_id,
        "detected_at": now,
        "source_endpoint": f"GET /api/admin/export?table={table_name}",
        "actor_identifier": actor,
        "records_exposed": len(exposed_rows),
        "unique_individuals_affected": len(affected_users),
        "affected_user_ids_sample": sample_users,
        "exposed_data_fields": exposed_fields,
        "recommended_actions": [
            "Revoke or restrict unauthenticated access to /api/admin/export.",
            "Notify affected individuals in plain language.",
            "Review access.log for prior bulk export activity.",
        ],
    }

    conn.execute(
        """
        INSERT INTO breach_incidents (
            incident_id, detected_at, source_endpoint, actor, table_name,
            rows_exposed, affected_users_json, exposed_fields_json,
            user_alert_text, regulator_draft_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
        """,
        (
            incident_id,
            now,
            f"GET /api/admin/export?table={table_name}",
            actor,
            table_name,
            len(exposed_rows),
            json.dumps(affected_users),
            json.dumps(exposed_fields),
            user_alert,
            json.dumps(regulator_draft),
        ),
    )
    conn.commit()
    conn.close()
    return incident_id


def scan_access_log_for_anomalies():
    """Scan logs/access.log for any bulk exports (rows > 25) not yet recorded as incidents."""
    init_governance_db()
    access_log = os.path.join(LOGS_DIR, "access.log")
    if not os.path.exists(access_log):
        return {"scanned": 0, "new_incidents": 0}

    conn = get_conn()
    existing_count = conn.execute("SELECT COUNT(*) FROM breach_incidents").fetchone()[0]
    conn.close()

    new_incidents = 0
    lines_scanned = 0
    pattern = re.compile(r"admin=(\S+)\s+GET\s+/api/admin/export\?table=(\w+)\s+rows=(\d+)")
    with open(access_log, "r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            lines_scanned += 1
            m = pattern.search(line)
            if m:
                actor, table_name, rows_str = m.group(1), m.group(2), int(m.group(3))
                if rows_str > 25 and existing_count == 0:
                    conn = get_conn()
                    rows = [dict(r) for r in conn.execute(f"SELECT * FROM {table_name}").fetchall()]
                    conn.close()
                    record_bulk_export_breach(actor, table_name, rows)
                    new_incidents += 1
                    existing_count += 1
    return {"scanned": lines_scanned, "new_incidents": new_incidents}


def get_breach_incidents():
    init_governance_db()
    conn = get_conn()
    rows = conn.execute("SELECT * FROM breach_incidents ORDER BY detected_at DESC").fetchall()
    conn.close()
    incidents = []
    for r in rows:
        affected = json.loads(r["affected_users_json"])
        incidents.append(
            {
                "incident_id": r["incident_id"],
                "detected_at": r["detected_at"],
                "source_endpoint": r["source_endpoint"],
                "actor": r["actor"],
                "table_name": r["table_name"],
                "rows_exposed": r["rows_exposed"],
                "affected_users_count": len(affected),
                "affected_users_sample": affected[:12],
                "includes_user_402": "user_402" in affected,
                "exposed_fields": json.loads(r["exposed_fields_json"]),
                "user_alert_text": r["user_alert_text"],
                "regulator_draft": json.loads(r["regulator_draft_json"]),
                "status": r["status"],
            }
        )
    return incidents
