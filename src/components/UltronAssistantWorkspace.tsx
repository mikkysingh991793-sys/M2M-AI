import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileSearch,
  FolderCheck,
  Home,
  KeyRound,
  Laptop,
  Lock,
  Mic,
  MicOff,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useUltron, type UltronSpeechLocale } from '../context/UltronContext';
import { MarkdownMessage } from './MarkdownMessage';
import { PWAInstallButton } from './PWAInstallBanner';
import type { UltronVoiceTimbre } from '../utils/ultronAudioFx';

type UltronTab = 'console' | 'identity' | 'safeguards' | 'devices' | 'roadmap';

const ROADMAP_KEY = 'm2m_ultron_roadmap_v2';

const DEFAULT_ROADMAP = [
  { id: 'p1', phase: 'Phase 1', title: 'Voice Assistant: Speech-to-text, Hindi/Global TTS & voice recognition', done: true },
  { id: 'p2', phase: 'Phase 2', title: 'M2M AI Integration: App controls, document search & reminder scheduling', done: true },
  { id: 'p3', phase: 'Phase 3', title: 'Android Control: Foreground background listener, Intents, ADB & Biometrics', done: true },
  { id: 'p4', phase: 'Phase 4', title: 'Windows 11 Control: FastAPI + Python background service, file search & safe shutdown', done: true },
  { id: 'p5', phase: 'Phase 5', title: 'Personal Data & Safeguards: Authorized folders, SQLite/local vault & activity logs', done: true },
  { id: 'p6', phase: 'Phase 6', title: 'Advanced ULTRON: Online/offline modes, wake-word daemon & multi-device sync', done: true },
];

const LANGUAGE_PRESETS: Array<{ label: string; locale: UltronSpeechLocale }> = [
  { label: 'Any Language (Auto)', locale: 'en-IN' },
  { label: 'Hindi (हिन्दी · Native Accent)', locale: 'hi-IN' },
  { label: 'English (India / Hinglish)', locale: 'en-IN' },
  { label: 'English (US)', locale: 'en-US' },
  { label: 'English (UK)', locale: 'en-GB' },
  { label: 'Punjabi (ਪੰਜਾਬੀ)', locale: 'pa-IN' },
  { label: 'Urdu (اردو)', locale: 'ur-PK' },
  { label: 'Bengali (বাংলা)', locale: 'bn-IN' },
  { label: 'Tamil (தமிழ்)', locale: 'ta-IN' },
  { label: 'Telugu (తెలుగు)', locale: 'te-IN' },
  { label: 'Spanish (Español)', locale: 'es-ES' },
  { label: 'Arabic (العربية)', locale: 'ar-SA' },
  { label: 'French (Français)', locale: 'fr-FR' },
  { label: 'German (Deutsch)', locale: 'de-DE' },
  { label: 'Japanese (日本語)', locale: 'ja-JP' },
];

const PYTHON_WINDOWS_DAEMON_SCRIPT = `"""
ULTRON Windows/Laptop Always-On Background & Wireless ADB Bridge Service
Architecture: Python + FastAPI + SQLite + WebSocket Bridge + Android ADB Wireless + Wake-Word Listener
Keeps running in the background even AFTER closing M2M AI in the browser!

Install dependencies:
  pip install fastapi uvicorn websockets pyautogui SpeechRecognition pyaudio pyttsx3 pydantic

Install Android Platform Tools (ADB):
  Windows: winget install Google.PlatformTools  (or extract platform-tools to PATH)
  macOS:   brew install android-platform-tools
  Linux:   sudo apt install adb

Run standalone (local WS ws://127.0.0.1:8765 + FastAPI http://127.0.0.1:8766):
  python ultron_windows_daemon.py

Run & connect remotely with M2M AI Cloud Bridge:
  python ultron_windows_daemon.py --bridge wss://YOUR_M2M_HOST/ws/ultron-bridge --code YOUR_CODE
"""
import argparse, asyncio, ipaddress, json, os, re, shutil, sqlite3, subprocess, threading, time, webbrowser
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from fastapi import FastAPI
from pydantic import BaseModel
import uvicorn
import websockets

try:
    import pyautogui
except Exception:
    pyautogui = None

try:
    import speech_recognition as sr
except Exception:
    sr = None

DB_PATH = Path.home() / ".ultron_m2m" / "ultron_local.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
AUTHORIZED_FOLDERS = [str(Path.home() / "Documents")]
PENDING_CONFIRMATIONS = {}

def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY, title TEXT, when_text TEXT, done INTEGER DEFAULT 0, created_at TEXT)")
    conn.execute("CREATE TABLE IF NOT EXISTS activity_log (id INTEGER PRIMARY KEY, action TEXT, status TEXT, detail TEXT, created_at TEXT)")
    conn.commit()
    conn.close()

def log_activity(action, status, detail=""):
    conn = sqlite3.connect(DB_PATH)
    conn.execute("INSERT INTO activity_log (action, status, detail, created_at) VALUES (?, ?, ?, ?)",
                 (action, status, detail[:300], datetime.utcnow().isoformat()))
    conn.commit()
    conn.close()

ANDROID_PACKAGES = {
    "whatsapp": "com.whatsapp",
    "youtube": "com.google.android.youtube",
    "instagram": "com.instagram.android",
    "chrome": "com.android.chrome",
    "camera": "com.android.camera",
    "settings": "com.android.settings",
    "maps": "com.google.android.apps.maps",
    "spotify": "com.spotify.music",
    "telegram": "org.telegram.messenger",
    "gmail": "com.google.android.gm",
    "phone": "com.google.android.dialer",
    "dialer": "com.google.android.dialer",
    "messages": "com.google.android.apps.messaging",
    "play store": "com.android.vending",
    "calculator": "com.google.android.calculator",
    "photos": "com.google.android.apps.photos",
}

ANDROID_KEYEVENTS = {
    "home": "3",
    "back": "4",
    "call": "5",
    "endcall": "6",
    "volume_up": "24",
    "volume_down": "25",
    "power": "26",
    "play_pause": "85",
    "recents": "187",
    "wakeup": "224",
}

DESKTOP_APPS = {
    "notepad": ["notepad.exe"] if os.name == "nt" else ["gedit"],
    "calculator": ["calc.exe"] if os.name == "nt" else ["gnome-calculator"],
    "chrome": ["chrome"] if os.name == "nt" else ["google-chrome"],
    "vscode": ["code"],
    "explorer": ["explorer.exe"] if os.name == "nt" else ["xdg-open", "."],
    "cmd": ["cmd.exe"] if os.name == "nt" else ["x-terminal-emulator"],
}

def is_valid_ipv4(ip: str) -> bool:
    try:
        ipaddress.IPv4Address(str(ip).strip())
        return True
    except Exception:
        return False

def parse_port(val) -> int:
    try:
        p = int(str(val).strip())
        return p if 1 <= p <= 65535 else 0
    except Exception:
        return 0

def search_authorized_files(query):
    q = (query or "").lower().strip()
    matches = []
    for folder in AUTHORIZED_FOLDERS:
        p = Path(folder)
        if not p.exists():
            continue
        for root, _dirs, files in os.walk(p):
            for fname in files:
                if not q or q in fname.lower():
                    matches.append(str(Path(root) / fname))
                    if len(matches) >= 15:
                        return matches
    return matches

def run_adb(args, timeout=20):
    if not shutil.which("adb"):
        return False, "ADB (Android Platform Tools) is not installed or not in PATH. Install via: winget install Google.PlatformTools"
    try:
        proc = subprocess.run(["adb"] + args, capture_output=True, text=True, timeout=timeout, shell=False)
        out = ((proc.stdout or "") + ("\\n" + proc.stderr if proc.stderr else "")).strip()
        return proc.returncode == 0, out or ("OK" if proc.returncode == 0 else "ADB command failed.")
    except Exception as exc:
        return False, str(exc)

def get_adb_devices_snapshot():
    available = bool(shutil.which("adb"))
    if not available:
        return {
            "adbAvailable": False,
            "devicesRaw": "ADB binary not found in PATH. Install Android Platform Tools.",
        }
    ok, out = run_adb(["devices", "-l"], timeout=10)
    return {
        "adbAvailable": True,
        "devicesRaw": out if ok else f"Error querying adb devices: {out}",
    }

def execute_action(payload):
    action = str(payload.get("action", "")).strip()

    if action == "adb_devices":
        snap = get_adb_devices_snapshot()
        log_activity("adb_devices", "ok" if snap["adbAvailable"] else "missing_adb", snap["devicesRaw"][:200])
        return snap["adbAvailable"], snap["devicesRaw"], snap

    if action == "adb_pair":
        ip = str(payload.get("ip", "")).strip()
        pair_port = parse_port(payload.get("pairPort", ""))
        pair_code = re.sub(r"\\D", "", str(payload.get("pairCode", "")).strip())
        if not is_valid_ipv4(ip) or not pair_port or not re.fullmatch(r"\\d{6}", pair_code):
            return False, "Provide valid Phone IPv4, Pairing Port (1-65535), and 6-digit Wireless Pairing Code.", get_adb_devices_snapshot()
        ok, out = run_adb(["pair", f"{ip}:{pair_port}", pair_code], timeout=25)
        snap = get_adb_devices_snapshot()
        log_activity("adb_pair", "paired" if ok else "failed", f"{ip}:{pair_port} -> {out[:160]}")
        return ok, f"ADB Pair ({ip}:{pair_port}): {out}", snap

    if action == "adb_connect":
        ip = str(payload.get("ip", "")).strip()
        conn_port = parse_port(payload.get("connectPort", 5555))
        if not is_valid_ipv4(ip) or not conn_port:
            return False, "Provide valid Phone IPv4 and Wireless Debugging Connect Port (1-65535).", get_adb_devices_snapshot()
        ok, out = run_adb(["connect", f"{ip}:{conn_port}"], timeout=15)
        snap = get_adb_devices_snapshot()
        connected_ok = ok and ("connected" in out.lower() or "already" in out.lower())
        log_activity("adb_connect", "connected" if connected_ok else "failed", f"{ip}:{conn_port} -> {out[:160]}")
        return connected_ok, f"ADB Connect ({ip}:{conn_port}): {out}\\n\\n{snap['devicesRaw']}", snap

    if action == "adb_disconnect":
        ip = str(payload.get("ip", "")).strip()
        conn_port = parse_port(payload.get("connectPort", ""))
        args = ["disconnect", f"{ip}:{conn_port}"] if (is_valid_ipv4(ip) and conn_port) else ["disconnect"]
        ok, out = run_adb(args, timeout=10)
        snap = get_adb_devices_snapshot()
        return ok, f"{out}\\n\\n{snap['devicesRaw']}", snap

    if action == "adb_tcpip":
        port = parse_port(payload.get("connectPort", 5555)) or 5555
        ok, out = run_adb(["tcpip", str(port)], timeout=15)
        snap = get_adb_devices_snapshot()
        return ok, f"ADB TCP/IP port {port}: {out}", snap

    if action == "system_shutdown":
        if not payload.get("confirmed"):
            PENDING_CONFIRMATIONS["shutdown"] = time.time()
            log_activity("shutdown", "awaiting_confirm", "Requires explicit user confirmation")
            return False, "Please confirm shutdown before powering off.", None
        log_activity("shutdown", "executed", "User confirmed shutdown")
        if os.name == "nt":
            subprocess.Popen(["shutdown", "/s", "/t", "5"])
        return True, "Shutting down in 5 seconds...", None

    if action == "search_authorized_docs":
        files = search_authorized_files(payload.get("query", ""))
        log_activity("search_authorized_docs", "completed", f"Found {len(files)} file(s)")
        return True, "Authorized files: " + (", ".join(files[:5]) if files else "no match found"), None

    if action == "add_reminder":
        conn = sqlite3.connect(DB_PATH)
        conn.execute("INSERT INTO reminders (title, when_text, created_at) VALUES (?, ?, ?)",
                     (payload.get("title", "Reminder"), payload.get("when", "Upcoming"), datetime.utcnow().isoformat()))
        conn.commit()
        conn.close()
        log_activity("add_reminder", "saved", payload.get("title", ""))
        return True, f"Saved reminder to SQLite: {payload.get('title')}", None

    if action == "open_url" and payload.get("url"):
        url = str(payload["url"]).strip()
        if not re.match(r"^https?://", url, re.I):
            return False, "Only http:// or https:// URLs are permitted.", None
        webbrowser.open(url)
        log_activity("open_url", "executed", url)
        return True, f"Opened URL on desktop: {url}", None

    if action == "open_app" and payload.get("appName"):
        key = str(payload["appName"]).lower().strip()
        cmd_args = DESKTOP_APPS.get(key)
        if not cmd_args:
            return False, f"App '{key}' is not in the safe Windows launch allowlist.", None
        subprocess.Popen(cmd_args, shell=False)
        log_activity("open_app", "executed", " ".join(cmd_args))
        return True, f"Launched app: {' '.join(cmd_args)}", None

    if action == "type_text" and payload.get("text"):
        if pyautogui is None:
            return False, "Install pyautogui to type text on Windows.", None
        pyautogui.write(str(payload["text"]), interval=0.01)
        return True, "Typed text on desktop.", None

    if action == "phone_open_app":
        app = str(payload.get("appName", "")).lower().strip()
        pkg = ANDROID_PACKAGES.get(app)
        if not pkg:
            return False, f"Unknown package for {app}", None
        ok, out = run_adb(["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"])
        return ok, f"Launched {pkg} on Android phone." if ok else out, None

    if action == "phone_open_url" and payload.get("url"):
        url = str(payload["url"]).strip()
        if not re.match(r"^https?://", url, re.I):
            return False, "Only http:// or https:// URLs are allowed.", None
        ok, out = run_adb(["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url])
        return ok, f"Opened URL on Android phone: {url}" if ok else out, None

    if action == "phone_call" and payload.get("number"):
        num = re.sub(r"[^\\d+]", "", str(payload["number"]))
        if not re.fullmatch(r"\\+?\\d{6,16}", num):
            return False, "Invalid phone number format.", None
        ok, out = run_adb(["shell", "am", "start", "-a", "android.intent.action.DIAL", "-d", f"tel:{num}"])
        return ok, f"Opened dialer for {num} on Android phone." if ok else out, None

    if action == "phone_keyevent":
        key = str(payload.get("key", "")).lower().strip()
        code = ANDROID_KEYEVENTS.get(key)
        if not code:
            return False, f"Unsupported Android keyevent: {key}", None
        ok, out = run_adb(["shell", "input", "keyevent", code])
        return ok, f"Sent '{key}' keyevent to Android phone." if ok else out, None

    if action == "phone_swipe":
        direction = str(payload.get("direction", "up")).lower().strip()
        coords = {
            "up": ["540", "1600", "540", "600", "280"],
            "down": ["540", "600", "540", "1600", "280"],
            "left": ["900", "1100", "180", "1100", "260"],
            "right": ["180", "1100", "900", "1100", "260"],
        }.get(direction)
        if not coords:
            return False, f"Invalid swipe direction: {direction}", None
        ok, out = run_adb(["shell", "input", "swipe"] + coords)
        return ok, f"Swiped {direction} on Android screen." if ok else out, None

    if action == "phone_tap":
        try:
            x = int(payload.get("x", 0))
            y = int(payload.get("y", 0))
        except Exception:
            return False, "Invalid tap coordinates.", None
        ok, out = run_adb(["shell", "input", "tap", str(x), str(y)])
        return ok, f"Tapped ({x}, {y}) on Android screen." if ok else out, None

    if action == "phone_type_text" and payload.get("text"):
        safe_txt = str(payload["text"]).replace(" ", "%s")
        ok, out = run_adb(["shell", "input", "text", safe_txt])
        return ok, "Typed text on Android phone." if ok else out, None

    if action == "phone_read_screen" or action == "phone_smart_tap":
        ok, _ = run_adb(["shell", "uiautomator", "dump", "/sdcard/ultron_ui.xml"], timeout=15)
        if not ok:
            return False, "Could not capture Android UI tree (connect phone via ADB first).", None
        ok_cat, xml_raw = run_adb(["exec-out", "cat", "/sdcard/ultron_ui.xml"], timeout=15)
        if not ok_cat or "<hierarchy" not in xml_raw:
            return False, "UI XML empty or unreadable.", None
        try:
            root = ET.fromstring(xml_raw[xml_raw.index("<hierarchy"):])
        except Exception as exc:
            return False, f"Failed to parse UI XML: {exc}", None

        labels = []
        target = str(payload.get("targetText", "")).lower().strip()
        for node in root.iter("node"):
            txt = (node.attrib.get("text") or "").strip()
            desc = (node.attrib.get("content-desc") or "").strip()
            label = txt or desc
            if label and label not in labels:
                labels.append(label)
            if action == "phone_smart_tap" and target and target in label.lower():
                m = re.findall(r"\\d+", node.attrib.get("bounds", ""))
                if len(m) == 4:
                    cx = (int(m[0]) + int(m[2])) // 2
                    cy = (int(m[1]) + int(m[3])) // 2
                    tap_ok, tap_out = run_adb(["shell", "input", "tap", str(cx), str(cy)])
                    return tap_ok, f"Tapped '{label}' at ({cx}, {cy})." if tap_ok else tap_out, None
        if action == "phone_smart_tap":
            return False, f"Could not find '{target}' on current phone screen.", None
        preview = " · ".join(labels[:18]) if labels else "No readable text nodes on screen."
        return True, f"Phone Screen Elements: {preview}", None

    return False, f"Unknown action: {action}", None

app = FastAPI(title="ULTRON Background & ADB Wireless Daemon")

class AdbPairBody(BaseModel):
    ip: str
    pairPort: int
    pairCode: str

class AdbConnectBody(BaseModel):
    ip: str
    connectPort: int = 5555

@app.get("/health")
def health():
    return {"ok": True, "service": "ULTRON Daemon", "adbAvailable": bool(shutil.which("adb")), "db": str(DB_PATH)}

@app.get("/adb/devices")
def http_adb_devices():
    ok, summary, data = execute_action({"action": "adb_devices"})
    return {"ok": ok, "summary": summary, "data": data}

@app.post("/adb/pair")
def http_adb_pair(body: AdbPairBody):
    ok, summary, data = execute_action({"action": "adb_pair", "ip": body.ip, "pairPort": body.pairPort, "pairCode": body.pairCode})
    return {"ok": ok, "summary": summary, "data": data}

@app.post("/adb/connect")
def http_adb_connect(body: AdbConnectBody):
    ok, summary, data = execute_action({"action": "adb_connect", "ip": body.ip, "connectPort": body.connectPort})
    return {"ok": ok, "summary": summary, "data": data}

@app.get("/reminders")
def list_reminders():
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("SELECT id, title, when_text, done, created_at FROM reminders ORDER BY id DESC LIMIT 50").fetchall()
    conn.close()
    return {"reminders": [{"id": r[0], "title": r[1], "when": r[2], "done": bool(r[3])} for r in rows]}

def background_wakeword_thread():
    if sr is None:
        print("[VOICE] Install SpeechRecognition + pyaudio for always-on offline wake-word listening.")
        return
    recognizer = sr.Recognizer()
    mic = sr.Microphone()
    print("[VOICE] Background wake-word active (even without browser open). Say 'Hey ULTRON'...")
    with mic as source:
        recognizer.adjust_for_ambient_noise(source, duration=0.8)
    while True:
        try:
            with mic as source:
                audio = recognizer.listen(source, timeout=5, phrase_time_limit=7)
            text = recognizer.recognize_google(audio, language="hi-IN")
            low = text.lower()
            if "ultron" in low or "अल्ट्रॉन" in low:
                print(f"[ULTRON HEARD] {text}")
                if "documents" in low or "document" in low:
                    print(execute_action({"action": "search_authorized_docs", "query": ""}))
                elif "m2m" in low:
                    webbrowser.open("http://localhost:3000")
                elif "shutdown" in low:
                    print("Please confirm shutdown verbally or via ULTRON UI.")
        except Exception:
            time.sleep(0.4)

async def local_ws_handler(ws):
    async for msg in ws:
        data = json.loads(msg)
        if data.get("action") in ("system_shutdown", "system_restart"):
            data["confirmed"] = True
        ok, summary, result_data = execute_action(data)
        await ws.send(json.dumps({
            "type": "command_result",
            "action": data.get("action", ""),
            "ok": ok,
            "summary": summary,
            "data": result_data,
        }))

async def bridge_client_loop(bridge_url, pairing_code):
    if not bridge_url or not pairing_code:
        return
    while True:
        try:
            async with websockets.connect(bridge_url) as ws:
                await ws.send(json.dumps({
                    "type": "register",
                    "pairingCode": pairing_code,
                    "role": "desktop-agent",
                    "deviceName": "Laptop + Wireless ADB Daemon",
                    "capabilities": ["desktop_apps", "sqlite_docs", "adb_wireless", "adb_phone_touch"],
                }))
                print("[BRIDGE] Connected to M2M AI Cloud Bridge!")
                snap = get_adb_devices_snapshot()
                await ws.send(json.dumps({
                    "type": "adb_status",
                    "adbAvailable": snap["adbAvailable"],
                    "devicesRaw": snap["devicesRaw"],
                }))
                async for raw in ws:
                    msg = json.loads(raw)
                    if msg.get("type") == "command" and isinstance(msg.get("payload"), dict):
                        payload = msg["payload"]
                        ok, summary, result_data = execute_action(payload)
                        await ws.send(json.dumps({
                            "type": "command_result",
                            "action": payload.get("action", ""),
                            "ok": ok,
                            "summary": summary,
                            "data": result_data,
                        }))
        except Exception as exc:
            print("[BRIDGE] Reconnecting in 5s:", exc)
            await asyncio.sleep(5)

async def start_async_services(bridge_url, pairing_code):
    local_server = await websockets.serve(local_ws_handler, "127.0.0.1", 8765)
    print("ULTRON WebSocket active on ws://127.0.0.1:8765 (FastAPI HTTP on http://127.0.0.1:8766)")
    tasks = [local_server.wait_closed()]
    if bridge_url and pairing_code:
        tasks.append(bridge_client_loop(bridge_url, pairing_code))
    await asyncio.gather(*tasks)

if __name__ == "__main__":
    init_db()
    parser = argparse.ArgumentParser()
    parser.add_argument("--bridge", default="", help="wss://.../ws/ultron-bridge")
    parser.add_argument("--code", default="", help="ULTRON pairing code")
    args = parser.parse_args()

    threading.Thread(target=background_wakeword_thread, daemon=True).start()
    threading.Thread(target=lambda: uvicorn.run(app, host="127.0.0.1", port=8766, log_level="warning"), daemon=True).start()
    asyncio.run(start_async_services(args.bridge, args.code))
`;

const ANDROID_KOTLIN_FOREGROUND_SERVICE = `// Android Native Always-On ULTRON Companion Service (Kotlin)
// Add to AndroidManifest.xml:
//   <uses-permission android:name="android.permission.RECORD_AUDIO" />
//   <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
//   <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
//   <uses-permission android:name="android.permission.USE_BIOMETRIC" />
//
// Keeps ULTRON listening & connected to M2M AI even AFTER closing/swiping away the browser or app!

package com.m2mai.ultron

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.NotificationCompat
import okhttp3.*

class UltronBackgroundService : Service() {
    private var recognizer: SpeechRecognizer? = null
    private var ws: WebSocket? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForegroundNotification()
        connectUltronBridge(
            wsUrl = intent?.getStringExtra("bridgeUrl") ?: "wss://YOUR_M2M_HOST/ws/ultron-bridge",
            pairingCode = intent?.getStringExtra("pairingCode") ?: ""
        )
        startContinuousHindiAndEnglishListening()
        return START_STICKY // Auto-restarts if Android OS kills background process
    }

    private fun startForegroundNotification() {
        val channelId = "ultron_always_on"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(channelId, "ULTRON Background Voice", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
        val notif: Notification = NotificationCompat.Builder(this, channelId)
            .setContentTitle("ULTRON Active in Background")
            .setContentText("Say 'Hey ULTRON' in Hindi or any language")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
        startForeground(101, notif)
    }

    private fun connectUltronBridge(wsUrl: String, pairingCode: String) {
        val client = OkHttpClient()
        val req = Request.Builder().url(wsUrl).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (pairingCode.isNotBlank()) {
                    webSocket.send("""{"type":"register","pairingCode":"$pairingCode","role":"phone-agent","deviceName":"Android Background Service"}""")
                }
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                // Route supported Intents (launch WhatsApp/YouTube) safely; NEVER execute delete/payment without BiometricPrompt
            }
        })
    }

    private fun startContinuousHindiAndEnglishListening() {
        recognizer = SpeechRecognizer.createSpeechRecognizer(this)
        val recIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN") // Supports native Hindi & Hinglish
        }
        recognizer?.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                val spoken = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                if (spoken.contains("ultron", ignoreCase = true) || spoken.contains("अल्ट्रॉन")) {
                    // Send command over ws or handle locally offline
                }
                recognizer?.startListening(recIntent)
            }
            override fun onError(error: Int) { recognizer?.startListening(recIntent) }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        recognizer?.startListening(recIntent)
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
`;

export function UltronAssistantWorkspace() {
  const {
    voiceProfile,
    saveVoiceProfile,
    voiceUnlocked,
    setVoiceUnlocked,
    isListening,
    isSpeaking,
    isProcessing,
    wakeWordOnly,
    setWakeWordOnly,
    voiceOutputEnabled,
    setVoiceOutputEnabled,
    statusLabel,
    streamingReply,
    smartSuggestion,
    dismissSuggestion,
    error,
    autoRetrySeconds,
    cancelAutoRetry,
    hasLastCommand,
    retryLastCommand,
    logs,
    clearLogs,
    pendingAction,
    confirmPendingAction,
    cancelPendingAction,
    authorizedDocs,
    addAuthorizedDoc,
    removeAuthorizedDoc,
    authorizedFolders,
    addAuthorizedFolder,
    removeAuthorizedFolder,
    reminders,
    addReminder,
    toggleReminderDone,
    removeReminder,
    auditTrail,
    clearAuditTrail,
    executeUltronCommand,
    toggleVoiceListening,
    stopSpeaking,
    testUltronVoice,
    enrollVoiceprint,
    enrollingVoice,
    desktopWsUrl,
    setDesktopWsUrl,
    desktopStatus,
    connectDesktopAgent,
    sendDesktopPayload,
    bridgeRole,
    setBridgeRole,
    bridgeStatus,
    connectedDevices,
    selfDeviceId,
    pairingCode,
    joinedPairingCode,
    adbBridgeState,
    generatePairingCode,
    joinBridgeWithCode,
    leavePairingCodeBridge,
    connectCloudBridge,
    sendBridgeCommand,
    runWirelessAdbAction,
    haUrl,
    setHaUrl,
    haToken,
    setHaToken,
  } = useUltron();

  const [activeTab, setActiveTab] = useState<UltronTab>(() =>
    joinedPairingCode ? 'devices' : 'console'
  );
  const [commandInput, setCommandInput] = useState('');
  const [pinEntry, setPinEntry] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedAndroid, setCopiedAndroid] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedAdbCmds, setCopiedAdbCmds] = useState(false);
  const [copiedDocId, setCopiedDocId] = useState<string | null>(null);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [bridgeQrDataUrl, setBridgeQrDataUrl] = useState<string | null>(null);

  const [adbPhoneIp, setAdbPhoneIp] = useState('192.168.1.25');
  const [adbPairPort, setAdbPairPort] = useState('37123');
  const [adbPairCode, setAdbPairCode] = useState('');
  const [adbConnectPort, setAdbConnectPort] = useState('5555');
  const [adbNotice, setAdbNotice] = useState<string | null>(null);

  const [newFolderInput, setNewFolderInput] = useState('');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocSummary, setNewDocSummary] = useState('');
  const [newReminderTitle, setNewReminderTitle] = useState('');
  const [newReminderWhen, setNewReminderWhen] = useState('');

  const [roadmap, setRoadmap] = useState<typeof DEFAULT_ROADMAP>(() => {
    try {
      const saved = localStorage.getItem(ROADMAP_KEY);
      if (saved) return JSON.parse(saved) as typeof DEFAULT_ROADMAP;
    } catch {
      // ignore
    }
    return DEFAULT_ROADMAP;
  });

  const logsEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs, streamingReply]);

  useEffect(() => {
    if (!pairingCode || typeof window === 'undefined') {
      setBridgeQrDataUrl(null);
      return;
    }
    const pairLink = `${window.location.origin}/?ultron_pair=${encodeURIComponent(pairingCode)}`;
    void QRCode.toDataURL(pairLink, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setBridgeQrDataUrl(url))
      .catch(() => setBridgeQrDataUrl(null));
  }, [pairingCode]);

  const handleCopyDoc = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedDocId(id);
    setTimeout(() => setCopiedDocId(null), 1600);
  };

  const downloadTextFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const bridgeWsFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/ultron-bridge`
      : 'wss://YOUR_APP_HOST/ws/ultron-bridge';

  const cleanPhoneIp = adbPhoneIp.trim() || '192.168.1.25';
  const cleanPairPort = adbPairPort.replace(/\D/g, '') || '37123';
  const cleanPairCode = adbPairCode.replace(/\D/g, '').slice(0, 6) || '123456';
  const cleanConnectPort = adbConnectPort.replace(/\D/g, '') || '5555';

  const isIpv4Valid = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(cleanPhoneIp);
  const isPairPortValid = Number(cleanPairPort) >= 1 && Number(cleanPairPort) <= 65535;
  const isPairCodeValid = /^\d{6}$/.test(adbPairCode.replace(/\D/g, ''));
  const isConnectPortValid = Number(cleanConnectPort) >= 1 && Number(cleanConnectPort) <= 65535;

  const generatedAdbCommands = [
    `adb pair ${cleanPhoneIp}:${cleanPairPort} ${cleanPairCode}`,
    `adb connect ${cleanPhoneIp}:${cleanConnectPort}`,
    `adb devices -l`,
  ].join('\n');

  const windowsAdbBatchScript = `@echo off
title ULTRON Wireless ADB Pair & Connect
echo Checking Android Platform Tools (adb)...
where adb >nul 2>&1
if errorlevel 1 (
  echo ADB not found. Installing via winget...
  winget install -e --id Google.PlatformTools
  pause
  exit /b 1
)
echo.
echo Step 1: Pairing with phone at ${cleanPhoneIp}:${cleanPairPort} ...
adb pair ${cleanPhoneIp}:${cleanPairPort} ${cleanPairCode}
echo.
echo Step 2: Connecting wireless debugging at ${cleanPhoneIp}:${cleanConnectPort} ...
adb connect ${cleanPhoneIp}:${cleanConnectPort}
echo.
echo Step 3: Connected ADB Devices:
adb devices -l
echo.
${pairingCode ? `echo Step 4: Starting ULTRON Bridge Daemon...\npython "%~dp0ultron_windows_daemon.py" --bridge ${bridgeWsFullUrl} --code ${pairingCode}` : 'pause'}
`;

  const unixAdbShellScript = `#!/usr/bin/env bash
set -e
if ! command -v adb >/dev/null 2>&1; then
  echo "ADB not found. Install android-platform-tools (brew install android-platform-tools / sudo apt install adb)."
  exit 1
fi
echo "Pairing with ${cleanPhoneIp}:${cleanPairPort}..."
adb pair "${cleanPhoneIp}:${cleanPairPort}" "${cleanPairCode}"
echo "Connecting to ${cleanPhoneIp}:${cleanConnectPort}..."
adb connect "${cleanPhoneIp}:${cleanConnectPort}"
echo "Connected ADB devices:"
adb devices -l
${pairingCode ? `python3 "$(dirname "$0")/ultron_windows_daemon.py" --bridge "${bridgeWsFullUrl}" --code "${pairingCode}"` : ''}
`;

  const triggerAdbAction = (
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    const res = runWirelessAdbAction(payload);
    if (res.dispatched) {
      setAdbNotice(
        `${successMsg} (sent via ${res.via === 'local' ? 'Local Daemon ws://127.0.0.1:8765' : 'Cloud Bridge'}).`
      );
    } else {
      setAdbNotice(
        'No Python + ADB Desktop Agent is connected yet. Copy the ADB commands below or run ultron_windows_daemon.py on your laptop first.'
      );
    }
  };

  const triggerPhoneAction = (payload: Record<string, unknown>, label: string) => {
    const localOk = sendDesktopPayload(payload);
    const bridgeOk = sendBridgeCommand('phone', payload);
    if (!localOk && !bridgeOk) {
      void executeUltronCommand(label);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950">
      {/* Top Sub-Navigation & Voice Controls Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
          {(
            [
              { id: 'console', label: 'Voice Console' },
              { id: 'identity', label: 'Hindi & All-Language Voice' },
              { id: 'safeguards', label: 'Safeguards, Vault & Schedule' },
              { id: 'devices', label: 'Always-On Background & Bridge' },
              { id: 'roadmap', label: '6-Phase Architecture' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <PWAInstallButton compact />

          <select
            aria-label="ULTRON spoken and reply language"
            value={voiceProfile.language}
            onChange={(e) => {
              const chosen = LANGUAGE_PRESETS.find((l) => l.label === e.target.value);
              saveVoiceProfile({
                ...voiceProfile,
                language: e.target.value,
                speechLocale: chosen ? chosen.locale : voiceProfile.speechLocale,
              });
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            {LANGUAGE_PRESETS.map((l) => (
              <option key={l.label} value={l.label}>
                {l.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void testUltronVoice()}
            disabled={isSpeaking}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            Test Ultron Voice
          </button>

          {isSpeaking ? (
            <button
              type="button"
              onClick={stopSpeaking}
              className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Stop Audio</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setVoiceOutputEnabled(!voiceOutputEnabled)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                voiceOutputEnabled
                  ? 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{voiceOutputEnabled ? 'Voice On' : 'Muted'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: ULTRON Voice Console */}
      {activeTab === 'console' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* HUD Listening Banner */}
          <div className="px-4 sm:px-6 py-5 bg-slate-950 text-white border-b border-slate-800">
            <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={toggleVoiceListening}
                  aria-label="Toggle ULTRON listening mode"
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
                    isListening
                      ? 'bg-blue-600 ring-4 ring-blue-500/30 text-white'
                      : isSpeaking
                        ? 'bg-emerald-600 ring-4 ring-emerald-500/30 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {isListening ? <Mic className="w-6 h-6 animate-pulse" /> : <MicOff className="w-6 h-6" />}
                </button>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-xs font-bold tracking-[0.2em] text-blue-400 uppercase">
                      ULTRON
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>Online</span>
                    </span>
                    <span className="text-[11px] text-slate-300">{statusLabel}</span>
                    <span className="text-[11px] text-blue-300 font-medium">
                      · {voiceProfile.timbre === 'hindi_native_deep'
                        ? 'Hindi Native Baritone'
                        : voiceProfile.timbre === 'ultron_metallic'
                          ? 'Deep Metallic AI Voice'
                          : voiceProfile.timbre === 'deep_commander'
                            ? 'Deep Bass Commander'
                            : 'Natural Butler Voice'}
                    </span>
                  </div>
                  <h2 className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight text-white">
                    Voice assistant active · {voiceProfile.bossName}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Hindi, Native Indian accent &amp; All Languages · Wake word: "{voiceProfile.wakeWord}" · PIN Safeguard Armed
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceProfile.alwaysOnBackground}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, alwaysOnBackground: e.target.checked })
                    }
                    className="accent-blue-600"
                  />
                  <span>Always-On Background</span>
                </label>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wakeWordOnly}
                    onChange={(e) => setWakeWordOnly(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Wake Word Only</span>
                </label>
                <button
                  type="button"
                  onClick={toggleVoiceListening}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                    isListening
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{isListening ? 'Stop Listening' : 'Start Listening Mode'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Command History + Pending Confirmation Gate + Quick Actions */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            <div className="max-w-4xl mx-auto space-y-4">
              {/* Interactive Sensitive Action Confirmation Card */}
              {pendingAction && (
                <div className="p-4 rounded-xl border-2 border-amber-500/80 bg-amber-50 dark:bg-amber-950/40 space-y-3 shadow-md">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Security Confirmation Required · {pendingAction.title}
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                        {pendingAction.promptQuestion}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {pendingAction.requiresPin && (
                      <input
                        type="password"
                        value={confirmPinInput}
                        onChange={(e) => setConfirmPinInput(e.target.value)}
                        placeholder={`Enter Boss PIN (default ${voiceProfile.securityPin || '2026'})`}
                        maxLength={12}
                        className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-xs"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const pin = confirmPinInput;
                        setConfirmPinInput('');
                        void confirmPendingAction(pin);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      Verify PIN &amp; Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmPinInput('');
                        cancelPendingAction();
                      }}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Cancel Safely
                    </button>
                  </div>
                </div>
              )}

              {smartSuggestion && (
                <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-blue-950 dark:text-blue-200">
                    <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>{smartSuggestion}</span>
                  </div>
                  <button
                    type="button"
                    onClick={dismissSuggestion}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Quick ULTRON Workflows & Safeguard Demos */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'Open M2M AI',
                    cmd: 'ULTRON, open my M2M AI application.',
                  },
                  {
                    label: 'Find Authorized Docs',
                    cmd: 'ULTRON, find my important documents.',
                  },
                  {
                    label: 'Message Confirmation',
                    cmd: 'ULTRON, send a message to my friend.',
                  },
                  {
                    label: 'Safe PC Shutdown Check',
                    cmd: 'ULTRON, shut down my computer.',
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void executeUltronCommand(preset.cmd)}
                    className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600/60 transition-colors disabled:opacity-50"
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Play className="w-3 h-3 text-blue-600" />
                      <span>{preset.label}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      "{preset.cmd}"
                    </p>
                  </button>
                ))}
              </div>

              {/* Conversation & Execution Feed */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Live Command Stream ({connectedDevices.length} paired device
                    {connectedDevices.length === 1 ? '' : 's'} · {reminders.filter((r) => !r.done).length} active reminders)
                  </span>
                  <button
                    type="button"
                    onClick={clearLogs}
                    className="inline-flex items-center gap-1 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Log</span>
                  </button>
                </div>

                {logs.map((item) => (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border ${
                      item.role === 'ultron'
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {item.role === 'ultron' ? 'ULTRON' : voiceProfile.bossName}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.actionBadge && (
                          <span className="font-semibold text-blue-700 dark:text-blue-400">
                            {item.actionBadge}
                          </span>
                        )}
                        <span className="font-mono">{item.timestamp}</span>
                      </div>
                    </div>

                    <MarkdownMessage content={item.text} />

                    {item.matchedDocs && item.matchedDocs.length > 0 && (
                      <div className="mt-3 grid sm:grid-cols-2 gap-2">
                        {item.matchedDocs.map((doc) => (
                          <div
                            key={doc.id}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                          >
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {doc.title}
                            </p>
                            <p className="text-[11px] text-blue-600 dark:text-blue-400">
                              {doc.pathHint} · {doc.category}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {doc.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {item.documentDraft && (
                      <div className="mt-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Prepared Document Draft
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyDoc(item.id, item.documentDraft || '')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            {copiedDocId === item.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedDocId === item.id ? 'Copied' : 'Copy Document'}</span>
                          </button>
                        </div>
                        <MarkdownMessage content={item.documentDraft} />
                      </div>
                    )}
                  </div>
                ))}

                {streamingReply && (
                  <div className="p-4 rounded-xl border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900">
                    <div className="flex items-center justify-between mb-1.5 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">ULTRON</span>
                      <span className="text-[11px] font-semibold text-blue-600 animate-pulse">
                        Streaming Fast Reply...
                      </span>
                    </div>
                    <MarkdownMessage content={streamingReply} />
                  </div>
                )}

                <div ref={logsEndRef} />
              </div>
            </div>
          </div>

          {/* Command Bar */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-4">
            <div className="max-w-4xl mx-auto space-y-2">
              {error && (
                <div className="flex flex-wrap items-start justify-between gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {autoRetrySeconds !== null
                        ? `Busy right now — automatically retrying in ${autoRetrySeconds}s... (${error})`
                        : error}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {autoRetrySeconds !== null && (
                      <button
                        type="button"
                        onClick={cancelAutoRetry}
                        className="font-medium underline opacity-80 hover:opacity-100"
                      >
                        Cancel
                      </button>
                    )}
                    {/mic|microphone|permission/i.test(error) ? (
                      <button
                        type="button"
                        onClick={() => void toggleVoiceListening()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-700 hover:bg-red-800 text-white font-semibold shrink-0"
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>Allow &amp; Retry Mic</span>
                      </button>
                    ) : (
                      hasLastCommand && (
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => void retryLastCommand()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-700 hover:bg-red-800 text-white font-semibold shrink-0 disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry Now</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cmd = commandInput;
                  setCommandInput('');
                  void executeUltronCommand(cmd);
                }}
                className="flex items-center gap-3"
              >
                <input
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  disabled={isProcessing}
                  placeholder={`Speak or type in Hindi, Hinglish, English, or any language...`}
                  maxLength={2000}
                  className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={isProcessing || !commandInput.trim()}
                  className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Execute</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Hindi Native Accent & All-Language Voice Identity */}
      {activeTab === 'identity' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    ULTRON Hindi Native Accent, Multilingual Voice &amp; Security PIN
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Deep cinematic baritone tuned for Hindi, Indian English (Hinglish), and every world language.
                  </p>
                </div>
              </div>

              {/* Reference ULTRON Hindi Baritone Sample Clip */}
              <div className="p-4 rounded-xl bg-slate-950 text-white border border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-blue-400">
                      Reference ULTRON Hindi Voice Sample
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Calm, deep Indian-Hindi baritone vocal cadence used as target style for ULTRON replies.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      saveVoiceProfile({
                        ...voiceProfile,
                        timbre: 'hindi_native_deep',
                        language: 'Hindi (हिन्दी · Native Accent)',
                        speechLocale: 'hi-IN',
                      });
                      void executeUltronCommand('ULTRON, मुझे अपना परिचय हिंदी में दो।');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Speak Sample in Hindi
                  </button>
                </div>
                <audio
                  controls
                  preload="metadata"
                  src="/assets/aistudio/WhatsApp_Audio_2026-12-08_at_5.41.37_PM_1c23c68d.mpeg"
                  className="w-full h-9"
                />
              </div>

              {/* Voice Timbre Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ULTRON Voice Timbre (Gemini TTS + Clarity-Tuned Web Audio DSP)
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'hindi_native_deep',
                        title: 'Hindi Native Deep Baritone',
                        desc: 'Rich chest resonance + crisp Hindi/Indian-English vowel clarity',
                      },
                      {
                        id: 'ultron_metallic',
                        title: 'Deep Metallic AI (Default)',
                        desc: 'Cinematic sub-bass + tight harmonic sheen across all languages',
                      },
                      {
                        id: 'deep_commander',
                        title: 'Deep Bass Commander',
                        desc: 'Authoritative low-frequency voice with calm studio presence',
                      },
                      {
                        id: 'clean_butler',
                        title: 'Clean Natural Assistant',
                        desc: 'Unprocessed crystal-clear conversational delivery',
                      },
                    ] as Array<{ id: UltronVoiceTimbre; title: string; desc: string }>
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        saveVoiceProfile({ ...voiceProfile, timbre: preset.id })
                      }
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        voiceProfile.timbre === preset.id
                          ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {preset.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {preset.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Your Preferred Title
                  </label>
                  <input
                    type="text"
                    value={voiceProfile.bossName}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, bossName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Wake Word
                  </label>
                  <input
                    type="text"
                    value={voiceProfile.wakeWord}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, wakeWord: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mic Recognition Language
                  </label>
                  <select
                    value={voiceProfile.speechLocale}
                    onChange={(e) =>
                      saveVoiceProfile({
                        ...voiceProfile,
                        speechLocale: e.target.value as UltronSpeechLocale,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    {LANGUAGE_PRESETS.filter((p) => p.label !== 'Any Language (Auto)').map((p) => (
                      <option key={p.locale + p.label} value={p.locale}>
                        {p.label} ({p.locale})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Speaker Acoustic Voiceprint
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {voiceProfile.enrolledAt
                      ? `Registered ${voiceProfile.enrolledAt} · Peak Pitch ${voiceProfile.avgPitchHz} Hz · Energy ${voiceProfile.energySignature}`
                      : 'No voice sample enrolled yet. Speak "Hey ULTRON" while sampling.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={enrollingVoice}
                  onClick={() => void enrollVoiceprint()}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  {enrollingVoice ? 'Recording 2.2s Sample...' : 'Register My Voice'}
                </button>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceProfile.strictMode}
                    onChange={(e) => {
                      const nextStrict = e.target.checked;
                      saveVoiceProfile({ ...voiceProfile, strictMode: nextStrict });
                      setVoiceUnlocked(!nextStrict);
                    }}
                    className="accent-blue-600"
                  />
                  <span>Lock all commands until Boss PIN is verified</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={voiceProfile.securityPin}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, securityPin: e.target.value })
                    }
                    placeholder="Boss PIN (for shutdown/delete/payments)"
                    maxLength={12}
                    className="w-44 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  {voiceProfile.strictMode && (
                    <>
                      <input
                        type="password"
                        value={pinEntry}
                        onChange={(e) => setPinEntry(e.target.value)}
                        placeholder="Enter PIN to unlock"
                        className="w-36 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setVoiceUnlocked(pinEntry === voiceProfile.securityPin)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        {voiceUnlocked ? 'Verified' : 'Verify PIN'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Safeguards, Authorized Data Vault, Reminders & Activity Log */}
      {activeTab === 'safeguards' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Core Safeguards Policy Summary */}
            <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Active ULTRON Security &amp; Privacy Safeguards
                </h3>
              </div>
              <ul className="grid sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Reads ONLY files &amp; folders you explicitly authorize below</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Asks before sending messages, deleting files, payments or shutdown</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Requires Boss PIN (or phone Biometrics) for high-risk actions</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Redacts passwords, card PANs, CVVs &amp; OTPs before Gemini calls</span>
                </li>
              </ul>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Authorized Folders & Documents Vault */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2">
                  <FolderCheck className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Permitted Folders &amp; Documents
                  </h3>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500">Permitted Local Paths:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {authorizedFolders.map((folder) => (
                      <span
                        key={folder}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200"
                      >
                        <span>{folder}</span>
                        <button
                          type="button"
                          onClick={() => removeAuthorizedFolder(folder)}
                          className="text-slate-400 hover:text-red-500"
                          aria-label={`Revoke ${folder}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newFolderInput}
                      onChange={(e) => setNewFolderInput(e.target.value)}
                      placeholder="Authorize folder path (e.g. D:/Work)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addAuthorizedFolder(newFolderInput);
                        setNewFolderInput('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                    >
                      Allow
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Authorized Vault Documents ({authorizedDocs.length}):
                  </p>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {authorizedDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {doc.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{doc.summary}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAuthorizedDoc(doc.id)}
                          className="text-slate-400 hover:text-red-500 text-xs shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newDocTitle}
                      onChange={(e) => setNewDocTitle(e.target.value)}
                      placeholder="Document title (e.g. Client Agreement.pdf)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newDocSummary}
                        onChange={(e) => setNewDocSummary(e.target.value)}
                        placeholder="Short searchable note (never store passwords)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newDocTitle.trim()) return;
                          addAuthorizedDoc({
                            title: newDocTitle.trim(),
                            category: 'Authorized',
                            pathHint: authorizedFolders[0] || 'Vault',
                            summary: newDocSummary.trim() || 'Authorized document reference.',
                          });
                          setNewDocTitle('');
                          setNewDocSummary('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Reminders & Calendar Schedule */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Reminders &amp; Schedule ({reminders.length})
                  </h3>
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {reminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rem.done}
                          onChange={() => toggleReminderDone(rem.id)}
                          className="accent-blue-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className={`font-medium truncate ${rem.done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                            {rem.title}
                          </p>
                          <p className="text-[11px] text-slate-500">{rem.whenText}</p>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeReminder(rem.id)}
                        className="text-slate-400 hover:text-red-500 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <input
                    type="text"
                    value={newReminderTitle}
                    onChange={(e) => setNewReminderTitle(e.target.value)}
                    placeholder="Reminder task (e.g. Call client or join meeting)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newReminderWhen}
                      onChange={(e) => setNewReminderWhen(e.target.value)}
                      placeholder="When (e.g. Today 6:00 PM)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newReminderTitle.trim()) return;
                        addReminder(newReminderTitle, newReminderWhen || 'Upcoming');
                        setNewReminderTitle('');
                        setNewReminderWhen('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                    >
                      Schedule
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Persistent Security & Activity Log */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileSearch className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    ULTRON Activity &amp; Security Log ({auditTrail.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={clearAuditTrail}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Clear Audit Log
                </button>
              </div>
              <div className="overflow-x-auto max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Time</th>
                      <th className="py-2 pr-3 font-semibold">Action</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 font-semibold">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {auditTrail.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {entry.timestamp}
                        </td>
                        <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                          {entry.action}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              entry.risk === 'blocked'
                                ? 'text-red-600 dark:text-red-400'
                                : entry.risk === 'high'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {entry.status}
                          </span>
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-400">
                          {entry.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Always-On Background Operation (Even After Removing App/Browser) + Cross-Device Bridge */}
      {activeTab === 'devices' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Important Always-On Explanation Banner */}
            <div className="p-5 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/25 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Always-On Background Mode (Continues Even After Closing or Removing M2M AI Website)
                  </h3>
                </div>
                <PWAInstallButton />
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Web browsers automatically pause tab microphones once closed or removed from screen. To keep ULTRON listening continuously and executing commands after closing or removing M2M AI from your browser:
              </p>
              <div className="grid sm:grid-cols-3 gap-2.5 text-xs pt-1">
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">1. Standalone App (PWA)</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Install M2M ULTRON on your desktop or phone home screen for offline cache and dedicated app launch.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">2. Windows 11 Daemon</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Run <code className="font-mono">ultron_windows_daemon.py</code> (FastAPI + SQLite + wake-word thread) on Windows startup.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">3. Android Service (APK)</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Use <code className="font-mono">UltronBackgroundService.kt</code> (<code className="font-mono">START_STICKY</code> ForegroundService) so mic runs after swipe-away.
                  </p>
                </div>
              </div>
            </div>

            {/* Live Cross-Device Cloud Bridge (Laptop <-> Phone) */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-5 h-5 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Laptop &lt;-&gt; Phone Live Cloud Bridge
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Connect Laptop Browser, Phone Browser, and Desktop + ADB Agent over a single Pairing Code.
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-mono font-semibold capitalize ${
                    bridgeStatus === 'connected'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {bridgeStatus}
                  {joinedPairingCode ? ` · Paired (${joinedPairingCode})` : ''}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      This Device Role
                    </span>
                    <button
                      type="button"
                      onClick={() => void connectCloudBridge()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reconnect</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBridgeRole('laptop-browser')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                        bridgeRole === 'laptop-browser'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Laptop Console
                    </button>
                    <button
                      type="button"
                      onClick={() => setBridgeRole('phone-browser')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                        bridgeRole === 'phone-browser'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Phone Browser
                    </button>
                  </div>

                  {/* Enter Pairing Code to Join from Phone or Secondary Laptop */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Pair This Device Using Code
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="e.g. A1B2C3D4"
                        maxLength={12}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tracking-wider uppercase text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void joinBridgeWithCode(joinCodeInput)}
                        disabled={!joinCodeInput.trim()}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        Pair Now
                      </button>
                      {joinedPairingCode && (
                        <button
                          type="button"
                          onClick={leavePairingCodeBridge}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                        >
                          Unpair
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pt-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Connected Devices ({connectedDevices.length})
                    </p>
                    {connectedDevices.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Sign in or enter a pairing code to link Laptop &amp; Phone.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {connectedDevices.map((d) => (
                          <div
                            key={d.deviceId}
                            className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {d.deviceName}
                              {d.deviceId === selfDeviceId ? ' (This device)' : ''}
                            </span>
                            <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                              {d.role}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                      <span>Bridge Pairing Code &amp; Phone QR</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pairingCode && (
                        <button
                          type="button"
                          onClick={() => void generatePairingCode(true)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold whitespace-nowrap"
                        >
                          Rotate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void generatePairingCode(false)}
                        className="px-3 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap"
                      >
                        {pairingCode ? 'Active Code' : 'Generate Code'}
                      </button>
                    </div>
                  </div>

                  {pairingCode ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-3">
                        {bridgeQrDataUrl && (
                          <img
                            src={bridgeQrDataUrl}
                            alt={`QR link for pairing code ${pairingCode}`}
                            className="w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white font-mono tabular-nums text-sm font-bold tracking-widest">
                            <span>{pairingCode}</span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(pairingCode);
                                setCopiedCode(true);
                                setTimeout(() => setCopiedCode(false), 1600);
                              }}
                              className="text-[11px] font-sans font-semibold text-blue-400 hover:underline whitespace-nowrap"
                            >
                              {copiedCode ? 'Copied' : 'Copy Code'}
                            </button>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            Scan QR with your Phone camera to open M2M paired, or run the daemon below:
                          </p>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono break-all px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        python ultron_windows_daemon.py --bridge {bridgeWsFullUrl} --code {pairingCode}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Generate a 24h pairing code to link your Android phone browser, Python + ADB laptop agent, or Android companion service.
                    </p>
                  )}

                  {/* Quick Remote Phone Controls */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      Quick Phone Touch &amp; Navigation (ADB / Bridge)
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        {
                          label: 'Open WhatsApp',
                          payload: { action: 'phone_open_app', appName: 'whatsapp' },
                          cmd: 'Hey ULTRON, open WhatsApp on my phone',
                        },
                        {
                          label: 'Read Screen',
                          payload: { action: 'phone_read_screen' },
                          cmd: 'Hey ULTRON, read my phone screen',
                        },
                        {
                          label: 'Swipe Up',
                          payload: { action: 'phone_swipe', direction: 'up' },
                          cmd: 'Hey ULTRON, swipe up on my phone',
                        },
                        {
                          label: 'Home Key',
                          payload: { action: 'phone_keyevent', key: 'home' },
                          cmd: 'Hey ULTRON, press home on my phone',
                        },
                        {
                          label: 'Back Key',
                          payload: { action: 'phone_keyevent', key: 'back' },
                          cmd: 'Hey ULTRON, press back on my phone',
                        },
                        {
                          label: 'Ping Phone',
                          payload: {
                            action: 'speak',
                            text: 'Boss, your Laptop and Phone are connected via ULTRON Bridge.',
                          },
                          cmd: 'Hey ULTRON, test my phone connection',
                        },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => triggerPhoneAction(btn.payload, btn.cmd)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:border-blue-500 text-left truncate text-slate-800 dark:text-slate-200"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Android Wireless Debugging (ADB Pair Code + Wi-Fi Connect) Studio */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Terminal className="w-5 h-5 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Android Wireless Debugging (ADB Pair Code &amp; Wi-Fi Bridge)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pair your Android phone (Android 11+) and laptop over the same Wi-Fi without a USB cable.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {desktopStatus === 'connected'
                    ? 'Local Agent Linked'
                    : connectedDevices.some((d) => d.role === 'desktop-agent')
                      ? 'Cloud ADB Agent Linked'
                      : 'Command & Script Ready'}
                </span>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Phone Wi-Fi IP
                  </label>
                  <input
                    type="text"
                    value={adbPhoneIp}
                    onChange={(e) => setAdbPhoneIp(e.target.value)}
                    placeholder="192.168.1.25"
                    className={`w-full px-3 py-2 rounded-lg border bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-white ${
                      isIpv4Valid
                        ? 'border-slate-300 dark:border-slate-700'
                        : 'border-amber-500'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Pairing Port
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={adbPairPort}
                    onChange={(e) => setAdbPairPort(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    placeholder="37123"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    6-Digit Pairing Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={adbPairCode}
                    onChange={(e) => setAdbPairCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="482910"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums tracking-widest text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Debug Connect Port
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={adbConnectPort}
                    onChange={(e) => setAdbConnectPort(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    placeholder="5555"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!isIpv4Valid || !isPairPortValid || !isPairCodeValid}
                  onClick={() =>
                    triggerAdbAction(
                      {
                        action: 'adb_pair',
                        ip: cleanPhoneIp,
                        pairPort: Number(cleanPairPort),
                        pairCode: adbPairCode.replace(/\D/g, ''),
                      },
                      `Sent ADB wireless pair for ${cleanPhoneIp}:${cleanPairPort}`
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  Pair via Agent
                </button>
                <button
                  type="button"
                  disabled={!isIpv4Valid || !isConnectPortValid}
                  onClick={() =>
                    triggerAdbAction(
                      {
                        action: 'adb_connect',
                        ip: cleanPhoneIp,
                        connectPort: Number(cleanConnectPort),
                      },
                      `Sent ADB wireless connect for ${cleanPhoneIp}:${cleanConnectPort}`
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  Connect via Agent
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerAdbAction({ action: 'adb_devices' }, 'Requested live ADB device list')
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Check ADB Devices
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerAdbAction(
                      { action: 'adb_tcpip', connectPort: Number(cleanConnectPort) || 5555 },
                      'Enabled USB-to-Wi-Fi ADB port'
                    )
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Enable USB TCP/IP :5555
                </button>
              </div>

              {adbNotice && (
                <p className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 rounded-lg px-3 py-2">
                  {adbNotice}
                </p>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Generated ADB Wireless Commands
                    </span>
                    <div className="flex items-center gap-2.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(generatedAdbCommands);
                          setCopiedAdbCmds(true);
                          setTimeout(() => setCopiedAdbCmds(false), 1600);
                        }}
                        className="text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        {copiedAdbCmds ? 'Copied' : 'Copy Commands'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile('ultron_adb_wireless_pair.bat', windowsAdbBatchScript)
                        }
                        className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:underline whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>Windows .bat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile('ultron_adb_wireless_pair.sh', unixAdbShellScript)
                        }
                        className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:underline whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>Mac/Linux .sh</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono tabular-nums overflow-x-auto leading-relaxed">
                    {generatedAdbCommands}
                  </pre>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    On Phone: Settings -&gt; Developer options -&gt; Wireless debugging -&gt; tap &quot;Pair device with pairing code&quot; for Pairing Port &amp; 6-digit code, then use the main IP &amp; Port to connect.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Live ADB Output &amp; Devices
                    </span>
                    <span className="font-mono text-slate-500">
                      {adbBridgeState.updatedAt ? `Updated ${adbBridgeState.updatedAt}` : 'Waiting for agent'}
                    </span>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-emerald-300 text-[11px] font-mono overflow-x-auto min-h-[112px] max-h-40 whitespace-pre-wrap">
                    {adbBridgeState.lastOutput ||
                      adbBridgeState.devicesRaw ||
                      'No live ADB output yet. Start ultron_windows_daemon.py on your laptop and click "Check ADB Devices" or run the .bat/.sh script.'}
                  </pre>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Windows 11 Always-On Background Python + FastAPI + SQLite Daemon */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Laptop className="w-5 h-5 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Windows 11 Always-On Daemon
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 capitalize">
                    {desktopStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Python + FastAPI + SQLite + Offline Wake-Word Listener. Continues running independently after M2M AI is closed or uninstalled from your browser.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={desktopWsUrl}
                    onChange={(e) => setDesktopWsUrl(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={connectDesktopAgent}
                    className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                  >
                    {desktopStatus === 'connected' ? 'Disconnect' : 'Connect'}
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      ultron_windows_daemon.py
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(PYTHON_WINDOWS_DAEMON_SCRIPT);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 1600);
                        }}
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {copiedScript ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile('ultron_windows_daemon.py', PYTHON_WINDOWS_DAEMON_SCRIPT)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download .py</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            'start_ultron_background.bat',
                            `@echo off\nstart /B pythonw "%~dp0ultron_windows_daemon.py"\n`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        <Download className="w-3 h-3" />
                        <span>Startup .bat</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                    {PYTHON_WINDOWS_DAEMON_SCRIPT}
                  </pre>
                </div>
              </div>

              {/* Android Kotlin Foreground Service Kit */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Android Native Background Service Kit
                  </h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Native Kotlin <code className="font-mono">ForegroundService</code> (<code className="font-mono">START_STICKY</code> + <code className="font-mono">RECORD_AUDIO</code>) for Hindi &amp; global commands even after swiping away the browser.
                </p>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      UltronBackgroundService.kt
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(ANDROID_KOTLIN_FOREGROUND_SERVICE);
                          setCopiedAndroid(true);
                          setTimeout(() => setCopiedAndroid(false), 1600);
                        }}
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {copiedAndroid ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            'UltronBackgroundService.kt',
                            ANDROID_KOTLIN_FOREGROUND_SERVICE
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download .kt</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                    {ANDROID_KOTLIN_FOREGROUND_SERVICE}
                  </pre>
                </div>

                {/* Smart Home Bridge */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Home className="w-4 h-4 text-blue-600" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Smart Home (Home Assistant)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={haUrl}
                      onChange={(e) => setHaUrl(e.target.value)}
                      placeholder="http://homeassistant.local:8123"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="password"
                      value={haToken}
                      onChange={(e) => setHaToken(e.target.value)}
                      placeholder="HA Long-Lived Token"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {['Lights On', 'Lights Off', 'TV Toggle', 'AC Toggle'].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => void executeUltronCommand(`ULTRON, ${lbl}`)}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1"
                      >
                        <Tv className="w-3 h-3" />
                        <span>{lbl}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Honest OS Permissions & Background Security Matrix */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  System Security &amp; OS Boundary Transparency
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-semibold">Feature</th>
                      <th className="py-2 font-semibold">How ULTRON Handles It Securely</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                    <tr>
                      <td className="py-2 pr-4 font-medium">Keep running after closing M2M AI website</td>
                      <td className="py-2">Install Standalone PWA + run <code className="font-mono">ultron_windows_daemon.py</code> (Windows) or <code className="font-mono">UltronBackgroundService.kt</code> (Android)</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 font-medium">Permitted files &amp; sensitive actions</td>
                      <td className="py-2">Only reads folders/files you authorize; asks PIN + confirmation before sending messages, deleting files, payments, or shutdown</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 font-medium">Bypass Phone Lock Screen / Windows Login</td>
                      <td className="py-2 text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="inline w-3.5 h-3.5 mr-1" />
                        Respects Android &amp; Windows OS security — uses supported APIs with PIN/fingerprint confirmation instead of bypassing OS locks
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: 6-Phase Architecture & Capability Matrix */}
      {activeTab === 'roadmap' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    6-Phase ULTRON Development Plan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    M2M AI + Gemini API · Android (Flutter/Kotlin) · Windows 11 (Python + FastAPI + SQLite)
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                  {roadmap.filter((r) => r.done).length}/{roadmap.length} Complete
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {roadmap.map((step) => (
                  <label
                    key={step.id}
                    className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                      step.done
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={step.done}
                      onChange={() => {
                        const next = roadmap.map((r) =>
                          r.id === step.id ? { ...r, done: !r.done } : r
                        );
                        setRoadmap(next);
                        try {
                          localStorage.setItem(ROADMAP_KEY, JSON.stringify(next));
                        } catch {
                          // ignore
                        }
                      }}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <p className="text-[11px] font-bold text-blue-700 dark:text-blue-400">
                        {step.phase}
                      </p>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {step.title}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>AI Brain &amp; Voice</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  M2M AI + Gemini API · Hindi Native accent &amp; All languages speech-to-text / baritone TTS.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  <span>Android &amp; Windows 11</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Kotlin ForegroundService + Flutter starter on Android; Python + FastAPI + SQLite background daemon on PC.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Wifi className="w-4 h-4 text-blue-600" />
                  <span>Online &amp; Offline + Safeguards</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  PIN &amp; biometric confirmations, authorized folder boundaries, activity audit logs, and offline PWA cache.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
