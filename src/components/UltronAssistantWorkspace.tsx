import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Home,
  KeyRound,
  Laptop,
  Lock,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useUltron, type UltronSpeechLocale } from '../context/UltronContext';
import { MarkdownMessage } from './MarkdownMessage';
import type { UltronVoiceTimbre } from '../utils/ultronAudioFx';

type UltronTab = 'console' | 'identity' | 'devices' | 'roadmap';

const ROADMAP_KEY = 'm2m_ultron_roadmap_v1';

const DEFAULT_ROADMAP = [
  { id: 'p1', phase: 'Phase 1', title: 'ULTRON Brain, Fast Streaming & All Languages', done: true },
  { id: 'p2', phase: 'Phase 2', title: 'Voice Identity, Metallic Timbre & Wake Word', done: true },
  { id: 'p3', phase: 'Phase 3', title: 'Desktop Control (Local Python Agent)', done: true },
  { id: 'p4', phase: 'Phase 4', title: 'Android Phone Control & Touch (Wireless ADB + Bridge)', done: true },
  { id: 'p5', phase: 'Phase 5', title: 'Multi-Device Encrypted Cloud Relay', done: true },
  { id: 'p6', phase: 'Phase 6', title: 'Smart Home (Home Assistant IoT Bridge)', done: false },
  { id: 'p7', phase: 'Phase 7', title: 'Autonomous Screen-Aware Multi-Step Planning', done: false },
  { id: 'p8', phase: 'Phase 8', title: 'Native Android APK & Always-On Background Polish', done: false },
];

const LANGUAGE_PRESETS: Array<{ label: string; locale: UltronSpeechLocale }> = [
  { label: 'Any Language (Auto)', locale: 'en-IN' },
  { label: 'English (India / Hinglish)', locale: 'en-IN' },
  { label: 'Hindi (हिन्दी)', locale: 'hi-IN' },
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

const PYTHON_DESKTOP_ADB_SCRIPT = `"""
ULTRON Desktop + Android Phone ADB Controller (Free ₹0 Local Agent)
Supports:
  1. Direct local WebSocket from M2M AI (ws://127.0.0.1:8765)
  2. Remote Cloud Bridge to M2M AI (/ws/ultron-bridge) with your Pairing Code
  3. Full Desktop automation (open apps, type text, open URLs)
  4. Full Android Phone control & screen touch via USB or Wireless ADB
     (launch apps, tap buttons by screen text, swipe, read phone UI, dial calls)

Install requirements:
  pip install websockets pyautogui
  # Optional Android ADB platform-tools on PATH for Phone Control & Touch
Run:
  python ultron_desktop_agent.py
  # Or connect remotely across phone & laptop:
  python ultron_desktop_agent.py --bridge wss://YOUR_M2M_HOST/ws/ultron-bridge --code YOUR_CODE
"""
import argparse, asyncio, json, os, re, shutil, subprocess, sys, webbrowser
import xml.etree.ElementTree as ET
import websockets

try:
    import pyautogui
except Exception:
    pyautogui = None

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
    "calculator": "com.google.android.calculator",
    "play store": "com.android.vending",
    "facebook": "com.facebook.katana",
}

DESKTOP_APPS = {
    "notepad": "notepad.exe" if os.name == "nt" else "gedit",
    "calculator": "calc.exe" if os.name == "nt" else "gnome-calculator",
    "chrome": "chrome" if os.name == "nt" else "google-chrome",
    "vscode": "code",
    "vs code": "code",
    "explorer": "explorer.exe" if os.name == "nt" else "xdg-open .",
    "terminal": "cmd.exe" if os.name == "nt" else "x-terminal-emulator",
    "cmd": "cmd.exe",
}

def run_adb(args):
    if not shutil.which("adb"):
        return False, "ADB is not installed or not in PATH. Install Android Platform Tools."
    proc = subprocess.run(["adb"] + args, capture_output=True, text=True, timeout=15)
    ok = proc.returncode == 0
    out = (proc.stdout or proc.stderr or "").strip()
    return ok, out

def read_phone_ui_elements():
    ok, _ = run_adb(["shell", "uiautomator", "dump", "/sdcard/ultron_ui.xml"])
    if not ok:
        return False, [], "No unlocked Android device detected via ADB (connect USB or adb connect IP:5555)."
    ok, xml_text = run_adb(["shell", "cat", "/sdcard/ultron_ui.xml"])
    if not ok or "<hierarchy" not in xml_text:
        return False, [], "Unable to read Android UI hierarchy."
    elements = []
    try:
        root = ET.fromstring(xml_text[xml_text.index("<"):])
        for node in root.iter("node"):
            label = (node.attrib.get("text") or node.attrib.get("content-desc") or "").strip()
            bounds = node.attrib.get("bounds", "")
            m = re.match(r"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]", bounds)
            if label and m:
                x1, y1, x2, y2 = map(int, m.groups())
                elements.append({
                    "label": label,
                    "x": (x1 + x2) // 2,
                    "y": (y1 + y2) // 2,
                    "clickable": node.attrib.get("clickable") == "true",
                })
    except Exception as exc:
        return False, [], f"UI parse error: {exc}"
    return True, elements, "Phone UI scanned."

def execute_action(payload):
    action = payload.get("action", "")

    if action == "open_url" and payload.get("url"):
        webbrowser.open(payload["url"])
        return True, f"Opened URL on desktop: {payload['url']}"

    if action == "type_text" and payload.get("text"):
        if pyautogui is None:
            return False, "Install pyautogui (pip install pyautogui) to type on desktop."
        pyautogui.write(payload["text"], interval=0.01)
        return True, "Typed text on desktop."

    if action == "open_app" and payload.get("appName"):
        key = payload["appName"].lower().strip()
        cmd = DESKTOP_APPS.get(key, key)
        subprocess.Popen(cmd, shell=True)
        return True, f"Launched desktop application: {cmd}"

    if action == "phone_open_app":
        app = str(payload.get("appName", "")).lower().strip()
        pkg = ANDROID_PACKAGES.get(app)
        if not pkg:
            ok, out = run_adb(["shell", "pm", "list", "packages", app])
            if ok and out:
                pkg = out.splitlines()[0].replace("package:", "").strip()
        if not pkg:
            return False, f"Could not find Android package for '{app}'."
        ok, out = run_adb(["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"])
        return ok, f"Launched {pkg} on Android phone." if ok else out

    if action == "phone_open_url" and payload.get("url"):
        ok, out = run_adb(["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", payload["url"]])
        return ok, "Opened link on Android phone." if ok else out

    if action == "phone_call" and payload.get("number"):
        ok, out = run_adb(["shell", "am", "start", "-a", "android.intent.action.CALL", "-d", f"tel:{payload['number']}"])
        return ok, f"Calling {payload['number']} on phone." if ok else out

    if action == "phone_read_screen":
        ok, els, msg = read_phone_ui_elements()
        if not ok:
            return False, msg
        labels = [e["label"] for e in els[:15]]
        return True, "Phone screen visible items: " + (", ".join(labels) if labels else "none")

    if action == "phone_smart_tap" and payload.get("targetText"):
        target = str(payload["targetText"]).lower().strip()
        ok, els, msg = read_phone_ui_elements()
        if not ok:
            return False, msg
        for el in els:
            if target in el["label"].lower():
                tap_ok, tap_out = run_adb(["shell", "input", "tap", str(el["x"]), str(el["y"])])
                return tap_ok, f"Tapped '{el['label']}' at ({el['x']}, {el['y']}) on phone." if tap_ok else tap_out
        return False, f"Could not see '{payload['targetText']}' on your current phone screen."

    if action == "phone_tap" and "x" in payload and "y" in payload:
        ok, out = run_adb(["shell", "input", "tap", str(int(payload["x"])), str(int(payload["y"]))])
        return ok, f"Tapped phone screen ({payload['x']}, {payload['y']})." if ok else out

    if action == "phone_swipe":
        d = str(payload.get("direction", "up")).lower()
        coords = {
            "up": ["540", "1600", "540", "500"],
            "down": ["540", "500", "540", "1600"],
            "left": ["900", "1000", "150", "1000"],
            "right": ["150", "1000", "900", "1000"],
        }.get(d, ["540", "1600", "540", "500"])
        ok, out = run_adb(["shell", "input", "swipe"] + coords + ["250"])
        return ok, f"Swiped {d} on phone screen." if ok else out

    return False, f"Unknown action: {action}"

async def local_ws_handler(ws):
    async for msg in ws:
        data = json.loads(msg)
        ok, summary = execute_action(data)
        print("[LOCAL]", summary)
        await ws.send(json.dumps({"type": "command_result", "ok": ok, "summary": summary}))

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
                    "deviceName": "Laptop Python + ADB Agent",
                    "capabilities": ["desktop_apps", "desktop_type", "adb_phone_touch", "adb_phone_apps"],
                }))
                print("[BRIDGE] Connected to M2M AI Cloud Bridge!")
                async for raw in ws:
                    msg = json.loads(raw)
                    if msg.get("type") == "command" and isinstance(msg.get("payload"), dict):
                        ok, summary = execute_action(msg["payload"])
                        print("[BRIDGE CMD]", summary)
                        await ws.send(json.dumps({"type": "command_result", "ok": ok, "summary": summary}))
        except Exception as exc:
            print("[BRIDGE] Reconnecting in 5s:", exc)
            await asyncio.sleep(5)

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bridge", default="", help="wss://.../ws/ultron-bridge")
    parser.add_argument("--code", default="", help="ULTRON pairing code from M2M AI")
    args = parser.parse_args()

    local_server = await websockets.serve(local_ws_handler, "127.0.0.1", 8765)
    print("ULTRON Desktop + ADB Agent active on ws://127.0.0.1:8765")
    tasks = [local_server.wait_closed()]
    if args.bridge and args.code:
        tasks.append(bridge_client_loop(args.bridge, args.code))
    await asyncio.gather(*tasks)

if __name__ == "__main__":
    asyncio.run(main())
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
    logs,
    clearLogs,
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
    generatePairingCode,
    connectCloudBridge,
    sendBridgeCommand,
    haUrl,
    setHaUrl,
    haToken,
    setHaToken,
  } = useUltron();

  const [activeTab, setActiveTab] = useState<UltronTab>('console');
  const [commandInput, setCommandInput] = useState('');
  const [pinEntry, setPinEntry] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedDocId, setCopiedDocId] = useState<string | null>(null);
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

  const handleCopyDoc = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedDocId(id);
    setTimeout(() => setCopiedDocId(null), 1600);
  };

  const bridgeWsFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/ultron-bridge`
      : 'wss://YOUR_APP_HOST/ws/ultron-bridge';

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
              { id: 'identity', label: 'Voice & Metallic FX' },
              { id: 'devices', label: 'Phone & Desktop Bridge' },
              { id: 'roadmap', label: 'Architecture & Roadmap' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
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
          {/* Language Selector (Auto / Hindi / Hinglish / All World Languages) */}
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
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Test Ultron Voice
          </button>

          {isSpeaking ? (
            <button
              type="button"
              onClick={stopSpeaking}
              className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Stop Audio</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setVoiceOutputEnabled(!voiceOutputEnabled)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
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
                    <span className="text-[11px] text-slate-300">{statusLabel}</span>
                    <span className="text-[11px] text-emerald-400 font-medium">
                      · {voiceProfile.timbre === 'ultron_metallic' ? 'Deep Metallic AI Voice' : voiceProfile.timbre === 'deep_commander' ? 'Deep Bass Voice' : 'Natural Voice'}
                    </span>
                  </div>
                  <h2 className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight text-white">
                    HELLO, {voiceProfile.bossName.toUpperCase()}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Waiting for your command... Wake word: "{voiceProfile.wakeWord}" · Stays active across every M2M AI tool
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
                  className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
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

          {/* Command History + Quick Actions */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            <div className="max-w-4xl mx-auto space-y-4">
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

              {/* Quick Cross-Device & Multilingual Example Commands */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'Play Music (Background)',
                    cmd: 'Hey ULTRON, open YouTube and play relaxing focus music.',
                  },
                  {
                    label: 'Open WhatsApp on Phone',
                    cmd: 'Hey ULTRON, open WhatsApp on my phone.',
                  },
                  {
                    label: 'Hindi / Hinglish Talk',
                    cmd: 'Hey ULTRON, aaj ki top tech news short mein batao aur batao tum kya kya kar sakte ho.',
                  },
                  {
                    label: 'Type Desktop Document',
                    cmd: 'ULTRON, open my desktop and type a professional project proposal document.',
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
                  <span>Live Command Stream ({connectedDevices.length} paired device{connectedDevices.length === 1 ? '' : 's'})</span>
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
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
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
                  placeholder={`Talk to ULTRON in any language (e.g. "Hey ULTRON, open WhatsApp on my phone" or ask anything)...`}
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

      {/* Tab 2: Personal Voice Identity & Metallic Voice Engine */}
      {activeTab === 'identity' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Voice Identity, Metallic AI Timbre &amp; Language Settings
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Shape ULTRON’s deep metallic voice synthesizer, Boss recognition, and multilingual speech locale.
                  </p>
                </div>
              </div>

              {/* Voice Timbre Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ULTRON Voice Timbre (Web Audio Resonator + Gemini TTS)
                </label>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'ultron_metallic',
                        title: 'Deep Metallic AI',
                        desc: 'Cinematic sub-bass + dual metallic comb resonator (Default)',
                      },
                      {
                        id: 'deep_commander',
                        title: 'Deep Bass Commander',
                        desc: 'Heavy low-frequency pitch with calm studio presence',
                      },
                      {
                        id: 'clean_butler',
                        title: 'Clean Natural Butler',
                        desc: 'Unprocessed crisp conversational AI voice',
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
                    Mic Speech Recognition Locale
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
                    Speaker Acoustic Fingerprint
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
                    checked={voiceProfile.proactiveSuggestions}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, proactiveSuggestions: e.target.checked })
                    }
                    className="accent-blue-600"
                  />
                  <span>Show proactive ULTRON suggestions while switching M2M AI tools</span>
                </label>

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
                  <span>Lock sensitive commands until Boss PIN is verified</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={voiceProfile.securityPin}
                    onChange={(e) =>
                      saveVoiceProfile({ ...voiceProfile, securityPin: e.target.value })
                    }
                    placeholder="Set Boss PIN"
                    maxLength={12}
                    className="w-32 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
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

      {/* Tab 3: Phone & Desktop Bridge + Smart Home */}
      {activeTab === 'devices' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Live Cross-Device Cloud Bridge (Laptop <-> Phone) */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-5 h-5 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Laptop &lt;-&gt; Phone Live Cloud Bridge (/ws/ultron-bridge)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Open M2M AI on both your Laptop and Phone, or link the Python Desktop + ADB Agent using a Pairing Code.
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold capitalize ${
                    bridgeStatus === 'connected' ? 'text-emerald-600' : 'text-slate-500'
                  }`}
                >
                  {bridgeStatus}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      This Device Role
                    </span>
                    <button
                      type="button"
                      onClick={() => void connectCloudBridge()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reconnect</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBridgeRole('laptop-browser')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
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
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
                        bridgeRole === 'phone-browser'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Phone Browser
                    </button>
                  </div>

                  <div className="pt-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Connected Devices ({connectedDevices.length}):
                    </p>
                    {connectedDevices.length === 0 ? (
                      <p className="text-xs text-slate-500">Sign in to auto-link your devices.</p>
                    ) : (
                      <div className="space-y-1">
                        {connectedDevices.map((d) => (
                          <div
                            key={d.deviceId}
                            className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {d.deviceName} {d.deviceId === selfDeviceId ? '(This device)' : ''}
                            </span>
                            <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                              {d.role}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                      <span>Agent Pairing Code</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void generatePairingCode()}
                      className="px-3 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                    >
                      Generate Code
                    </button>
                  </div>
                  {pairingCode ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900 text-white font-mono text-sm font-bold tracking-widest">
                        <span>{pairingCode}</span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(
                              `python ultron_desktop_agent.py --bridge ${bridgeWsFullUrl} --code ${pairingCode}`
                            );
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 1600);
                          }}
                          className="text-[11px] font-sans font-semibold text-blue-400 hover:underline"
                        >
                          {copiedCode ? 'Copied Command' : 'Copy Run Command'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono break-all">
                        python ultron_desktop_agent.py --bridge {bridgeWsFullUrl} --code {pairingCode}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Generate a pairing code to connect your Laptop Python + Wireless ADB Phone Controller to your M2M AI account.
                    </p>
                  )}

                  {/* Quick Remote Phone Controls */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      Quick Phone Touch &amp; App Actions (via ADB / Bridge):
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        {
                          label: 'Open WhatsApp',
                          payload: { action: 'phone_open_app', appName: 'whatsapp' },
                          cmd: 'Hey ULTRON, open WhatsApp on my phone',
                        },
                        {
                          label: 'Read Phone Screen',
                          payload: { action: 'phone_read_screen' },
                          cmd: 'Hey ULTRON, read my phone screen',
                        },
                        {
                          label: 'Swipe Up Phone',
                          payload: { action: 'phone_swipe', direction: 'up' },
                          cmd: 'Hey ULTRON, swipe up on my phone',
                        },
                        {
                          label: 'Ping Paired Phone',
                          payload: { action: 'speak', text: 'Boss, your Laptop and Phone are connected via ULTRON Bridge.' },
                          cmd: 'Hey ULTRON, test my phone connection',
                        },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => triggerPhoneAction(btn.payload, btn.cmd)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:border-blue-500 text-left truncate"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Desktop + Phone ADB Agent */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Laptop className="w-5 h-5 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Laptop Desktop &amp; ADB Phone Agent
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 capitalize">
                    {desktopStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Connects your Laptop and Android Phone (via USB or Wireless ADB) so ULTRON can open external apps, type, read Android screen elements, and tap controls automatically.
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
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      ultron_desktop_agent.py (Desktop + Android ADB)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(PYTHON_DESKTOP_ADB_SCRIPT);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 1600);
                        }}
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {copiedScript ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([PYTHON_DESKTOP_ADB_SCRIPT], { type: 'text/plain' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = 'ultron_desktop_agent.py';
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download .py</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                    {PYTHON_DESKTOP_ADB_SCRIPT}
                  </pre>
                </div>
              </div>

              {/* Smart Home (Home Assistant) */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Home className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Smart Home (Home Assistant Bridge)
                  </h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Connect your Home Assistant instance to voice-control lights, switches, smart TVs, and air conditioners.
                </p>
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={haUrl}
                    onChange={(e) => setHaUrl(e.target.value)}
                    placeholder="http://homeassistant.local:8123"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="password"
                    value={haToken}
                    onChange={(e) => setHaToken(e.target.value)}
                    placeholder="Home Assistant Long-Lived Access Token"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { label: 'Lights On' },
                    { label: 'Lights Off' },
                    { label: 'TV Toggle' },
                    { label: 'AC Toggle' },
                  ].map((ctrl) => (
                    <button
                      key={ctrl.label}
                      type="button"
                      onClick={() => void executeUltronCommand(`ULTRON, ${ctrl.label}`)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>{ctrl.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Honest OS Permissions & Background Security Matrix */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  System Access, Cross-App Touch &amp; OS Security Reality
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-semibold">Capability</th>
                      <th className="py-2 font-semibold">How It Works Securely</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                    <tr>
                      <td className="py-2 pr-4 font-medium">Never stop working across M2M AI tools</td>
                      <td className="py-2">Active now — ULTRON stays mounted globally at app root with continuous mic, metallic voice &amp; suggestions</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 font-medium">Touch phone &amp; open external Android apps from Laptop</td>
                      <td className="py-2">Supported via the Python Desktop + Wireless ADB Agent (`adb shell input tap` + `uiautomator dump`) paired above</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 font-medium">Browser listening when another native app is in foreground</td>
                      <td className="py-2 text-amber-700 dark:text-amber-400">
                        Android &amp; iOS pause website microphones when another app covers the browser — run the Python Desktop Agent (or a Kotlin Android Accessibility Service) for OS-wide background wake-word
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 font-medium">Bypass Phone Lock Screen / Windows Login</td>
                      <td className="py-2 text-amber-700 dark:text-amber-400">
                        Blocked by Android &amp; Windows OS security — keep your PIN, fingerprint, face unlock, or Windows Hello enabled
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Roadmap & Free ₹0 Prototype Stack */}
      {activeTab === 'roadmap' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    8-Phase ULTRON Development Tracker (₹0 Free Prototype First)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Track each milestone from Fast Multilingual Brain and Metallic Voice to Android ADB &amp; Desktop control.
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
                  <span>Fast Brain &amp; Metallic Voice</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Low-latency streaming + Web Audio metallic voice resonator + every major world language.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  <span>Laptop + Android ADB Touch</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Launch external phone apps, inspect UI elements (`uiautomator`), and tap/swipe via Wireless ADB.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Wifi className="w-4 h-4 text-blue-600" />
                  <span>Encrypted Cloud Bridge</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Real-time WebSocket relay connecting Laptop, Phone, and Home Assistant under your account.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
