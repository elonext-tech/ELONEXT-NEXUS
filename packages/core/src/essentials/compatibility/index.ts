/** Pure routing policy. Probes come from the existing device/platform and authenticated NEXUS;
 * OS/brand/ABI/version alone NEVER imply a permission or an installed engine.
 * No permission requests, network requests, downloads or work are started here. */
export type Probe = 'ready' | 'permission_needed' | 'unsupported' | 'unavailable' | 'unknown';
export type Feature = 'speech_in' | 'speech_out' | 'camera' | 'image_read' | 'open_app' | 'notifications' | 'reply' | 'reminders';
export type Route = 'native' | 'installed_model' | 'titan_local' | 'titan_remote' | 'central' | 'text' | 'none';
export interface Evidence {
  platform: 'android' | 'windows' | 'web' | 'linux' | 'macos' | 'other';
  microphone?: Probe; camera?: Probe; localAsr?: Probe; installedAsr?: Probe;
  nativeTts?: Probe; titanLocal?: Probe; localVision?: Probe;
  openApp?: Probe; notifications?: Probe; reply?: Probe; reminders?: Probe;
  online?: boolean; signedIn?: boolean; voiceConsent?: boolean; ttsConsent?: boolean; imageConsent?: boolean;
  imageSelected?: boolean; centralAsr?: Probe; centralVision?: Probe; titanRemote?: Probe;
}
export interface Availability {
  state: Probe | 'offline' | 'limited';
  route: Route;
  reason: 'available' | 'permission_needed' | 'no_runtime' | 'unconfirmed' | 'temporarily_unavailable' | 'offline' | 'sign_in' | 'consent' | 'select_image' | 'fallback_text';
}
const known = (p?: Probe): Probe => p === 'ready' || p === 'permission_needed' || p === 'unsupported' || p === 'unavailable' ? p : 'unknown';
const available = (route: Route): Availability => ({ state: 'ready', route, reason: 'available' });
function unavailable(p?: Probe): Availability {
  const state = known(p);
  return {state, route:'none', reason:state === 'permission_needed' ? 'permission_needed' : state === 'unsupported' ? 'no_runtime' : state === 'unavailable' ? 'temporarily_unavailable' : 'unconfirmed'};
}
const local = (p?: Probe): Availability => known(p) === 'ready' ? available('native') : unavailable(p);
function network(e: Evidence, probe: Probe | undefined, consent: boolean | undefined, route: Route): Availability {
  if (known(probe) !== 'ready') return unavailable(probe);
  if (e.online !== true) return e.online === false ? {state:'offline',route:'none',reason:'offline'} : unavailable();
  if (e.signedIn !== true) return {state:'limited',route:'none',reason:'sign_in'};
  if (consent !== true) return {state:'limited',route:'none',reason:'consent'};
  return available(route);
}
/** Choose ONE possible route; an executor must recheck permissions/consent before using it. */
export function resolveCapability(feature: Feature, e: Evidence): Availability {
  switch (feature) {
    case 'speech_in': {
      if (known(e.microphone) !== 'ready') return unavailable(e.microphone);
      if (known(e.localAsr) === 'ready') return available('native');
      if (known(e.installedAsr) === 'ready') return available('installed_model');
      return network(e,e.centralAsr,e.voiceConsent,'central');
    }
    case 'speech_out': {
      if (known(e.titanLocal) === 'ready') return available('titan_local');
      const r=network(e,e.titanRemote,e.ttsConsent,'titan_remote');
      if(r.state==='ready')return r;
      if(known(e.nativeTts)==='ready')return {state:'limited',route:'native',reason:'available'}; // system voice, NOT TITAN
      return {state:'limited',route:'text',reason:'fallback_text'};
    }
    case 'camera': return local(e.camera);
    case 'image_read': {
      if(e.imageSelected!==true)return {state:'limited',route:'none',reason:'select_image'};
      if(known(e.localVision)==='ready')return available('installed_model');
      return network(e,e.centralVision,e.imageConsent,'central');
    }
    case 'open_app':return local(e.openApp);
    case 'notifications':return local(e.notifications);
    case 'reply': {
      if(known(e.notifications)!=='ready')return unavailable(e.notifications);
      return local(e.reply); // genuine RemoteInput/integration; opening compose is not reply
    }
    case 'reminders':return local(e.reminders);
    default:return unavailable();
  }
}
