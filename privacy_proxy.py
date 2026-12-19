"""
CodeBharat 2026 | PS 6: Drop-In Privacy Governance Middleware & Dashboard Server
Zero external dependencies (Python 3 standard library only).

Run: python privacy_proxy.py
- Automatically ensures seed app (app.py) is running on http://127.0.0.1:8000
- Exposes Privacy Middleware + Unified Dashboard on http://localhost:8080
"""
import json
import os
import socket
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import app as seed_app
import privacy_engine as pe

HERE = os.path.dirname(os.path.abspath(__file__))
UPSTREAM = "http://127.0.0.1:8000"
PROXY_PORT = 8080


def is_port_open(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def ensure_seed_app_running():
    if is_port_open("127.0.0.1", 8000):
        return None
    srv = ThreadingHTTPServer(("127.0.0.1", 8000), seed_app.H)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


class PrivacyProxyHandler(BaseHTTPRequestHandler):
    def _send_json(self, code, obj):
        body = json.dumps(obj, indent=2).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, code, content_type, data_bytes):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data_bytes)))
        self.end_headers()
        self.wfile.write(data_bytes)

    def _send_html(self, code, html_bytes):
        return self._send_file(code, "text/html; charset=utf-8", html_bytes)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _forward_to_upstream(self, method):
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(length) if length > 0 else None
        req = urllib.request.Request(UPSTREAM + self.path, data=body, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def do_GET(self):
        path_only = self.path.split("?")[0]

        if path_only == "/" or path_only == "/dashboard":
            dist_index = os.path.join(HERE, "frontend", "dist", "index.html")
            target = dist_index if os.path.exists(dist_index) else os.path.join(HERE, "dashboard.html")
            with open(target, "rb") as f:
                return self._send_html(200, f.read())

        if path_only.startswith("/assets/"):
            asset_path = os.path.normpath(os.path.join(HERE, "frontend", "dist", path_only.lstrip("/")))
            dist_root = os.path.normpath(os.path.join(HERE, "frontend", "dist"))
            if asset_path.startswith(dist_root) and os.path.isfile(asset_path):
                ctype = "application/javascript; charset=utf-8" if asset_path.endswith(".js") else "text/css; charset=utf-8"
                with open(asset_path, "rb") as f:
                    return self._send_file(200, ctype, f.read())

        if path_only.startswith("/privacy/api/consents/"):
            user_id = path_only.split("/")[-1]
            return self._send_json(200, pe.get_user_consents(user_id))

        if path_only.startswith("/privacy/api/audit/"):
            user_id = path_only.split("/")[-1]
            return self._send_json(200, {"entries": pe.get_consent_audit_log(user_id)})

        if path_only == "/privacy/api/consent/verify":
            return self._send_json(200, pe.verify_consent_chain())

        if path_only.startswith("/privacy/api/lineage/"):
            user_id = path_only.split("/")[-1]
            return self._send_json(200, pe.scan_user_lineage(user_id))

        if path_only.startswith("/privacy/api/erasure/history/"):
            user_id = path_only.split("/")[-1]
            return self._send_json(200, pe.get_erasure_history(user_id))

        if path_only == "/privacy/api/breach/incidents":
            return self._send_json(200, {"incidents": pe.get_breach_incidents()})

        # Proxy to seed app (and monitor bulk exports for breach detection)
        status, raw = self._forward_to_upstream("GET")
        if path_only == "/api/admin/export" and status == 200:
            try:
                rows = json.loads(raw.decode("utf-8"))
                table = (self.path.split("table=") + ["users"])[1].split("&")[0]
                if isinstance(rows, list) and len(rows) > 25:
                    pe.record_bulk_export_breach("staff_9", table, rows)
            except Exception:
                pass

        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        path_only = self.path.split("?")[0]

        if path_only.startswith("/privacy/api/consents/"):
            user_id = path_only.split("/")[-1]
            payload = self._read_json_body()
            try:
                res = pe.set_user_consent(
                    user_id, payload["purpose"], payload["action"], actor=payload.get("actor", "dashboard_user")
                )
                return self._send_json(200, res)
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if path_only.startswith("/privacy/api/retention/notice/"):
            user_id = path_only.split("/")[-1]
            return self._send_json(200, pe.simulate_retention_advance_notice(user_id))

        if path_only.startswith("/privacy/api/erase/"):
            user_id = path_only.split("/")[-1]
            payload = self._read_json_body()
            trigger = payload.get("trigger_type", "on_demand")
            return self._send_json(200, pe.erase_user_data(user_id, trigger_type=trigger))

        if path_only == "/privacy/api/breach/scan":
            return self._send_json(200, pe.scan_access_log_for_anomalies())

        # ENFORCEMENT HOOK: block POST /api/marketing/send/<id> when marketing_sms consent is withdrawn
        parts = path_only.strip("/").split("/")
        if parts[:3] == ["api", "marketing", "send"] and len(parts) == 4:
            user_id = parts[3]
            if not pe.is_consent_granted(user_id, "marketing_sms"):
                return self._send_json(
                    403,
                    {
                        "blocked": True,
                        "user_id": user_id,
                        "purpose": "marketing_sms",
                        "reason": "Consent withdrawn or absent for promotional marketing SMS.",
                        "guidance": pe.GUIDANCE_NOTICE,
                    },
                )

        status, raw = self._forward_to_upstream("POST")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    pe.init_governance_db()
    seed_srv = ensure_seed_app_running()
    print(f"Privacy Governance Dashboard & Middleware running at http://localhost:{PROXY_PORT}")
    print(f"Proxying seed app at {UPSTREAM}")
    try:
        ThreadingHTTPServer(("0.0.0.0", PROXY_PORT), PrivacyProxyHandler).serve_forever()
    finally:
        if seed_srv is not None:
            seed_srv.shutdown()
