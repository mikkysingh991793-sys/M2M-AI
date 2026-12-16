import React from 'react';
import {
  Bell,
  Camera,
  Cloud,
  ExternalLink,
  EyeOff,
  MapPin,
  Mic,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { LocationPermissionState } from '../../lib/locationPermission';

export interface SitePermissionsState {
  camera: boolean;
  microphone: boolean;
  location: boolean;
  notifications: boolean;
  popups: boolean;
}

interface BrowserPermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  permissions: SitePermissionsState;
  onTogglePermission: (key: keyof SitePermissionsState) => void;
  locationPermState: LocationPermissionState;
  onRequestBrowserLocation: () => void;
  adBlockEnabled: boolean;
  onToggleAdBlock: () => void;
  blockedTrackerCount: number;
  syncHistoryEnabled: boolean;
  onToggleSyncHistory: () => void;
  isSignedIn: boolean;
  isIncognitoFocused: boolean;
  onClearLocalHistory: () => void;
  onClearCloudHistory: () => void;
  onClearCookiesAndStorage: () => void;
  onClearDownloads: () => void;
}

export function BrowserPermissionsModal({
  isOpen,
  onClose,
  permissions,
  onTogglePermission,
  locationPermState,
  onRequestBrowserLocation,
  adBlockEnabled,
  onToggleAdBlock,
  blockedTrackerCount,
  syncHistoryEnabled,
  onToggleSyncHistory,
  isSignedIn,
  isIncognitoFocused,
  onClearLocalHistory,
  onClearCloudHistory,
  onClearCookiesAndStorage,
  onClearDownloads,
}: BrowserPermissionsModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[88vh] rounded-2xl border border-slate-700 bg-[#141720] text-slate-100 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">Website Permissions, Shield &amp; Privacy</h3>
              <p className="text-[11px] text-slate-400">
                Manage tracker protection, site permissions, cloud sync, and browsing data
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close permissions and privacy modal"
            className="p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {isIncognitoFocused && (
            <div className="p-3 rounded-xl border border-violet-500/40 bg-violet-950/40 text-violet-200 flex items-start gap-2.5">
              <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-violet-400" />
              <p>
                Incognito Private Session is active. No browsing history, cookies, or search activity is written to Firebase or browser storage.
              </p>
            </div>
          )}

          {/* Ad & Tracker Shield + Opt-in History Sync */}
          <div className="space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Shield &amp; Cloud Sync
            </h4>

            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-white">
                  Ad &amp; Tracker Blocking ({blockedTrackerCount} blocked in session)
                </p>
                <p className="text-[11px] text-slate-400">
                  Strips known ad networks, beacons, and tracking scripts inside proxied pages
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAdBlock}
                className={`px-3 py-1.5 rounded-lg font-bold shrink-0 ${
                  adBlockEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {adBlockEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2">
                <Cloud className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-white">Opt-In Browsing History Sync (Firebase)</p>
                  <p className="text-[11px] text-slate-400">
                    {isSignedIn
                      ? 'Only regular tabs sync when enabled; Private/Incognito sessions are never synced.'
                      : 'Sign in with Google to enable cross-device browsing history sync.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!isSignedIn}
                onClick={onToggleSyncHistory}
                className={`px-3 py-1.5 rounded-lg font-bold shrink-0 disabled:opacity-40 ${
                  syncHistoryEnabled && isSignedIn
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {syncHistoryEnabled && isSignedIn ? 'SYNC ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Website Permissions */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Website Permissions Interface
            </h4>
            <div className="grid sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRequestBrowserLocation}
                className="p-3 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between hover:bg-slate-900"
              >
                <span className="flex items-center gap-2 font-medium">
                  <MapPin className="w-4 h-4 text-blue-400" />
                  <span>Location (GPS)</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    locationPermState === 'granted'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-700 text-slate-200'
                  }`}
                >
                  {locationPermState.toUpperCase()}
                </span>
              </button>

              {(
                [
                  { key: 'microphone', label: 'Voice / Microphone', icon: Mic },
                  { key: 'camera', label: 'Camera Access', icon: Camera },
                  { key: 'notifications', label: 'Site Notifications', icon: Bell },
                  { key: 'popups', label: 'New Tab / External Links', icon: ExternalLink },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const enabled = permissions[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onTogglePermission(item.key)}
                    className="p-3 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-between hover:bg-slate-900"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Icon className="w-4 h-4 text-slate-300" />
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        enabled ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {enabled ? 'ALLOW' : 'BLOCK'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clear Browsing Data */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Clear Browsing Data
            </h4>
            <div className="grid sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClearLocalHistory}
                className="p-2.5 rounded-xl border border-red-900/60 bg-red-950/30 hover:bg-red-950/50 text-red-200 font-semibold flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Local History</span>
              </button>
              <button
                type="button"
                onClick={onClearCookiesAndStorage}
                className="p-2.5 rounded-xl border border-red-900/60 bg-red-950/30 hover:bg-red-950/50 text-red-200 font-semibold flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Cookies &amp; Cache</span>
              </button>
              <button
                type="button"
                onClick={onClearDownloads}
                className="p-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 font-semibold flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Downloads History</span>
              </button>
              {isSignedIn && (
                <button
                  type="button"
                  onClick={onClearCloudHistory}
                  className="p-2.5 rounded-xl border border-amber-800/60 bg-amber-950/30 hover:bg-amber-950/50 text-amber-200 font-semibold flex items-center justify-center gap-1.5"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Wipe Cloud Sync History</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
