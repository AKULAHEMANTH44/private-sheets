#!/usr/bin/env python3
"""Private Sheets zero-API-key Python backend.

Uses only the Python 3 standard library — no pip dependencies and no API keys.

Usage:
  1) Standalone Render / HTTP server (serves dist/ + /api/*):
       python3 backend/app.py
  2) CLI engine mode (called by server.ts over stdin/stdout):
       python3 backend/app.py --assist-json < payload.json
"""

from __future__ import annotations

import json
import mimetypes
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"


def _clean_text(value: Any, max_len: int = 200) -> str:
    if not isinstance(value, str):
        return ""
    return value.strip()[:max_len]


def _is_priority_tier(tier: str) -> bool:
    t = tier.strip().lower()
    return any(word in t for word in ("vip", "speaker", "keynote", "sponsor"))


def _format_time(raw: str) -> str:
    if not raw:
        return "earlier"
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt.strftime("%-I:%M %p")
    except Exception:
        return raw


def _parse_context(payload: dict[str, Any]) -> dict[str, Any]:
    raw_ctx = payload.get("context") if isinstance(payload.get("context"), dict) else {}
    title = _clean_text(raw_ctx.get("sheetTitle"), 120) or "Event Roster"
    attendees_raw = raw_ctx.get("attendees") if isinstance(raw_ctx.get("attendees"), list) else []

    attendees: list[dict[str, Any]] = []
    for item in attendees_raw[:500]:
        if not isinstance(item, dict):
            continue
        attendees.append(
            {
                "name": _clean_text(item.get("name"), 100) or "Unnamed guest",
                "company": _clean_text(item.get("company"), 100),
                "ticketType": _clean_text(item.get("ticketType"), 60) or "General",
                "checkedIn": bool(item.get("checkedIn")),
                "timestamp": _clean_text(item.get("timestamp"), 50),
                "notes": _clean_text(item.get("notes"), 200),
            }
        )

    total = int(raw_ctx.get("total") or len(attendees))
    checked_in = int(raw_ctx.get("checkedIn") or sum(1 for a in attendees if a["checkedIn"]))
    remaining = max(0, total - checked_in)
    rate = round((checked_in / total) * 100) if total > 0 else 0

    tiers_raw = raw_ctx.get("ticketBreakdown") if isinstance(raw_ctx.get("ticketBreakdown"), list) else []
    tiers: list[dict[str, Any]] = []
    if tiers_raw:
        for t in tiers_raw[:15]:
            if isinstance(t, dict):
                t_total = int(t.get("total") or 0)
                t_checked = int(t.get("checkedIn") or 0)
                tiers.append(
                    {
                        "tier": _clean_text(t.get("tier"), 60) or "General",
                        "total": t_total,
                        "checkedIn": t_checked,
                        "pct": round((t_checked / t_total) * 100) if t_total > 0 else 0,
                    }
                )
    else:
        tier_totals: Counter[str] = Counter()
        tier_checked: Counter[str] = Counter()
        for a in attendees:
            tier_totals[a["ticketType"]] += 1
            if a["checkedIn"]:
                tier_checked[a["ticketType"]] += 1
        for tier, t_total in tier_totals.most_common(12):
            t_checked = tier_checked[tier]
            tiers.append(
                {
                    "tier": tier,
                    "total": t_total,
                    "checkedIn": t_checked,
                    "pct": round((t_checked / t_total) * 100) if t_total > 0 else 0,
                }
            )

    return {
        "title": title,
        "total": total,
        "checkedIn": checked_in,
        "remaining": remaining,
        "rate": rate,
        "tiers": tiers,
        "attendees": attendees,
    }


def _generate_brief(ctx: dict[str, Any], prompt: str) -> str:
    attendees = ctx["attendees"]
    waiting_priority = [a for a in attendees if not a["checkedIn"] and _is_priority_tier(a["ticketType"])]
    arrived_priority = [a for a in attendees if a["checkedIn"] and _is_priority_tier(a["ticketType"])]
    with_notes = [a for a in attendees if not a["checkedIn"] and a["notes"]]

    lines = [
        f"Door Operations Brief — {ctx['title']}",
        f"• Attendance: {ctx['checkedIn']}/{ctx['total']} checked in ({ctx['rate']}%), {ctx['remaining']} remaining.",
    ]

    if waiting_priority:
        names = ", ".join(
            f"{a['name']} ({a['ticketType']})" for a in waiting_priority[:6]
        )
        suffix = f" +{len(waiting_priority) - 6} more" if len(waiting_priority) > 6 else ""
        lines.append(f"• Priority arrivals pending ({len(waiting_priority)}): {names}{suffix}.")
    else:
        lines.append(f"• Priority arrivals: All tracked VIP/Speaker guests have arrived ({len(arrived_priority)} checked in).")

    if with_notes:
        lines.append(
            f"• Desk notes to watch: {len(with_notes)} waiting guest(s) have special notes attached."
        )

    if ctx["tiers"]:
        slowest = min(ctx["tiers"], key=lambda t: t["pct"])
        lines.append(
            f"• Recommended focus: Prioritize the {slowest['tier']} lane ({slowest['checkedIn']}/{slowest['total']} checked in, {slowest['pct']}%)."
        )

    if "vip" in prompt.lower() and waiting_priority:
        lines.append("• VIP escort tip: Enable Audio chimes in Themes to hear the priority triad on scan.")

    return "\n".join(lines)


def _generate_draft(ctx: dict[str, Any], prompt: str) -> str:
    p = prompt.lower()
    title = ctx["title"]
    waiting_priority = [a for a in ctx["attendees"] if not a["checkedIn"] and _is_priority_tier(a["ticketType"])]

    if any(w in p for w in ("pa", "announcement", "stage", "mic")):
        return (
            f"Good morning everyone, and welcome to {title}! "
            f"We currently have {ctx['checkedIn']} guests inside. "
            "If you haven't picked up your badge yet, please stop by the main check-in desk with your QR code or name. "
            "We will begin shortly—thank you for joining us!"
        )

    if any(w in p for w in ("remind", "waiting", "late", "still", "sms", "text")):
        return (
            f"Quick reminder for {title}: check-in is open now and {ctx['checkedIn']} of {ctx['total']} guests have arrived. "
            "Head straight to the front desk or self check-in kiosk with your name or QR badge to grab your pass in seconds."
        )

    if any(w in p for w in ("vip", "speaker", "keynote")):
        pending_str = (
            f" (still expecting {', '.join(a['name'] for a in waiting_priority[:4])})"
            if waiting_priority
            else ""
        )
        return (
            f"Hi team — quick update from the {title} check-in desk. "
            f"We are at {ctx['rate']}% overall arrival ({ctx['checkedIn']}/{ctx['total']}){pending_str}. "
            "Please keep the priority lane clear and flag any badge updates immediately."
        )

    return (
        f"Welcome to {title}!\n\n"
        f"We are delighted to have you here today. Check-in is flowing smoothly "
        f"({ctx['checkedIn']} guests already arrived). Please visit our front desk or "
        "scan your QR badge at the kiosk to collect your pass.\n\n"
        "See you inside!"
    )


def _generate_qa(ctx: dict[str, Any], prompt: str) -> str:
    p = prompt.lower()
    attendees = ctx["attendees"]

    # Check if question mentions a specific guest or company
    mentioned = [
        a
        for a in attendees
        if (len(a["name"]) >= 3 and a["name"].lower() in p)
        or (len(a["company"]) >= 3 and a["company"].lower() in p)
    ]
    if mentioned and not any(w in p for w in ("all", "who has not", "remaining", "summary", "status")):
        lines = [f"Matched {len(mentioned)} guest record(s):"]
        for a in mentioned[:10]:
            status = f"Checked in at {_format_time(a['timestamp'])}" if a["checkedIn"] else "Waiting"
            note = f" — Note: {a['notes']}" if a["notes"] else ""
            company = f" · {a['company']}" if a["company"] else ""
            lines.append(f"• {a['name']}{company} ({a['ticketType']}): {status}{note}")
        return "\n".join(lines)

    if any(w in p for w in ("note", "diet", "vegan", "access", "special", "wheelchair", "allergy")):
        noted = [a for a in attendees if a["notes"]]
        if not noted:
            return "No attendees currently have front-desk notes recorded."
        lines = [f"{len(noted)} guest(s) have front-desk notes:"]
        for a in noted[:10]:
            status = "Arrived" if a["checkedIn"] else "Waiting"
            lines.append(f"• {a['name']} ({status}): {a['notes']}")
        return "\n".join(lines)

    if any(w in p for w in ("vip", "speaker", "keynote", "sponsor", "priority")):
        prio = [a for a in attendees if _is_priority_tier(a["ticketType"])]
        waiting = [a for a in prio if not a["checkedIn"]]
        arrived = [a for a in prio if a["checkedIn"]]
        lines = [f"Priority guests: {len(arrived)}/{len(prio)} checked in."]
        if waiting:
            lines.append("Waiting: " + ", ".join(f"{a['name']} ({a['ticketType']})" for a in waiting[:8]))
        if arrived:
            lines.append("Arrived: " + ", ".join(f"{a['name']} ({a['ticketType']})" for a in arrived[:8]))
        return "\n".join(lines)

    if any(w in p for w in ("not arrived", "waiting", "missing", "remaining", "who hasn't", "yet")):
        waiting = [a for a in attendees if not a["checkedIn"]]
        if not waiting:
            return f"All {ctx['total']} registered guests have checked in."
        sample = ", ".join(f"{a['name']} ({a['ticketType']})" for a in waiting[:12])
        more = f" and {len(waiting) - 12} more" if len(waiting) > 12 else ""
        return f"{ctx['remaining']} guest(s) have not arrived yet:\n• {sample}{more}."

    if any(w in p for w in ("checked in", "arrived", "recent", "who is here", "latest")):
        arrived = [a for a in attendees if a["checkedIn"]]
        if not arrived:
            return "No guests have checked in yet."
        arrived_sorted = sorted(arrived, key=lambda a: a["timestamp"], reverse=True)
        lines = [f"{ctx['checkedIn']} guest(s) checked in so far (most recent first):"]
        for a in arrived_sorted[:8]:
            lines.append(f"• {a['name']} ({a['ticketType']}) at {_format_time(a['timestamp'])}")
        return "\n".join(lines)

    if any(w in p for w in ("tier", "ticket", "pass", "breakdown")):
        if not ctx["tiers"]:
            return "No ticket tier data is loaded yet."
        lines = [f"Ticket tier breakdown for {ctx['title']}:"]
        for t in ctx["tiers"]:
            lines.append(f"• {t['tier']}: {t['checkedIn']}/{t['total']} checked in ({t['pct']}%)")
        return "\n".join(lines)

    if any(w in p for w in ("company", "org", "organization", "team")):
        counts = Counter(a["company"] for a in attendees if a["company"])
        if not counts:
            return "No company/organization values are filled in yet."
        lines = ["Top organizations in the roster:"]
        for name, count in counts.most_common(8):
            lines.append(f"• {name}: {count} guest(s)")
        return "\n".join(lines)

    # Default comprehensive summary
    lines = [
        f"{ctx['title']} status: {ctx['checkedIn']}/{ctx['total']} checked in ({ctx['rate']}%), {ctx['remaining']} waiting."
    ]
    if ctx["tiers"]:
        tier_str = ", ".join(f"{t['tier']} {t['checkedIn']}/{t['total']}" for t in ctx["tiers"][:5])
        lines.append(f"Tiers: {tier_str}.")
    waiting_prio = [a for a in attendees if not a["checkedIn"] and _is_priority_tier(a["ticketType"])]
    if waiting_prio:
        lines.append(
            f"Pending VIP/Speaker ({len(waiting_prio)}): "
            + ", ".join(a["name"] for a in waiting_prio[:5])
            + "."
        )
    return "\n".join(lines)


def generate_assist_response(payload: dict[str, Any]) -> dict[str, Any]:
    raw_mode = _clean_text(payload.get("mode"), 16).lower()
    mode = raw_mode if raw_mode in ("brief", "draft", "qa") else "qa"
    question = _clean_text(payload.get("question"), 800)
    if not question:
        raise ValueError("Please enter a question or prompt about your event roster.")

    ctx = _parse_context(payload)
    if mode == "brief":
        answer = _generate_brief(ctx, question)
    elif mode == "draft":
        answer = _generate_draft(ctx, question)
    else:
        answer = _generate_qa(ctx, question)

    return {"answer": answer, "engine": "python-local", "requiresApiKey": False}


class GatebookHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write(f"[private-sheets-py] {self.address_string()} - {fmt % args}\n")

    def _send_json(self, code: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        req_path = self.path.split("?", 1)[0]

        if req_path == "/api/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "backend": "python",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                },
            )
            return

        if req_path == "/api/ai/status":
            self._send_json(
                200,
                {
                    "available": True,
                    "mode": "python-local",
                    "requiresApiKey": False,
                },
            )
            return

        if req_path.startswith("/api/"):
            self._send_json(404, {"error": "Not found"})
            return

        # Serve compiled SPA assets from dist/
        if not DIST_DIR.exists():
            self._send_json(503, {"error": "Frontend build not found in dist/. Run npm run build first."})
            return

        safe_rel = req_path.lstrip("/")
        target = (DIST_DIR / safe_rel).resolve()
        if not str(target).startswith(str(DIST_DIR.resolve())) or not target.is_file():
            target = DIST_DIR / "index.html"

        data = target.read_bytes()
        mime, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        req_path = self.path.split("?", 1)[0]
        if req_path != "/api/ai/assist":
            self._send_json(404, {"error": "Not found"})
            return

        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 1_048_576:
            self._send_json(400, {"error": "Invalid request payload size."})
            return

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            result = generate_assist_response(payload)
            self._send_json(200, result)
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception:
            self._send_json(500, {"error": "Python backend could not process this request."})


def main() -> None:
    if "--assist-json" in sys.argv:
        try:
            raw = sys.stdin.read()
            payload = json.loads(raw) if raw.strip() else {}
            result = generate_assist_response(payload)
            sys.stdout.write(json.dumps(result))
        except ValueError as exc:
            sys.stdout.write(json.dumps({"error": str(exc)}))
            sys.exit(2)
        except Exception as exc:
            sys.stdout.write(json.dumps({"error": f"Python engine error: {exc}"}))
            sys.exit(1)
        return

    port = int(os.environ.get("PORT", "3000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), GatebookHandler)
    print(f"Private Sheets Python backend listening on http://0.0.0.0:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
