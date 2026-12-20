import {
  M2MBrowserShell,
  type WebBrowserWorkspaceProps,
} from './browser/M2MBrowserShell';

export function WebBrowserWorkspace(props: WebBrowserWorkspaceProps) {
  return <M2MBrowserShell {...props} />;
}

export default WebBrowserWorkspace;
