// Direct browser-to-browser link (WebRTC data channel) for fight traffic. The game server still
// matches the players and carries the handshake (RTCO / RTCA / RTCC messages, relayed like any
// other game message). If the direct link never opens (strict NAT), everything stays on the relay.
//   RTCO <k> <n> <base64 part>   offer SDP, part k of n (the relay caps one message at 600 bytes)
//   RTCA <k> <n> <base64 part>   answer SDP
//   RTCC <base64 json>           one ICE candidate

const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
const PART = 400;

let pc: RTCPeerConnection | null = null;
let dc: RTCDataChannel | null = null;
let relay: (msg: string) => void = () => undefined;
let deliver: (msg: string) => void = () => undefined;
let onOpen: () => void = () => undefined;
let parts: string[] = [];
let early: RTCIceCandidateInit[] = [];

const enc = (s: string) => btoa(unescape(encodeURIComponent(s)));
const dec = (s: string) => decodeURIComponent(escape(atob(s)));

export const open = () => dc !== null && dc.readyState === "open";

/** Start the handshake once matched. The host makes the offer; the guest answers it. */
export function start(host: boolean, sendRelay: (msg: string) => void, receive: (msg: string) => void, opened: () => void): void {
  stop();
  if (typeof RTCPeerConnection === "undefined") return;
  relay = sendRelay; deliver = receive; onOpen = opened;
  try { pc = new RTCPeerConnection({ iceServers: ICE }); } catch { pc = null; return; }
  const me = pc;
  me.onicecandidate = (e) => { if (pc === me && e.candidate) relay("RTCC " + enc(JSON.stringify(e.candidate.toJSON()))); };
  me.onconnectionstatechange = () => { if (pc === me && (me.connectionState === "failed" || me.connectionState === "closed")) drop(); };
  if (host) {
    // Lockstep packets repeat every unacknowledged input, so a lost or late one needs no resend.
    attach(me.createDataChannel("pm", { ordered: false, maxRetransmits: 0 }));
    me.createOffer()
      .then((o) => me.setLocalDescription(o))
      .then(() => { if (pc === me && me.localDescription) sendSdp("RTCO", me.localDescription.sdp); })
      .catch(() => stop());
  } else me.ondatachannel = (e) => { if (pc === me) attach(e.channel); };
}

function attach(ch: RTCDataChannel): void {
  dc = ch;
  ch.onopen = () => { if (dc === ch) onOpen(); };
  ch.onmessage = (e) => { if (dc === ch && typeof e.data === "string") deliver(e.data); };
  ch.onclose = () => { if (dc === ch) dc = null; };
}

function sendSdp(kind: string, sdp: string): void {
  const s = enc(sdp), n = Math.ceil(s.length / PART);
  for (let k = 0; k < n; k++) relay(kind + " " + k + " " + n + " " + s.slice(k * PART, (k + 1) * PART));
}

/** Handshake messages from the partner (through the relay). Returns true if it was one. */
export function handle(p: string[]): boolean {
  if (p[0] !== "RTCO" && p[0] !== "RTCA" && p[0] !== "RTCC") return false;
  const me = pc;
  if (!me) return true;
  if (p[0] === "RTCC") {
    if (p.length < 2) return true;
    let c: RTCIceCandidateInit;
    try { c = JSON.parse(dec(p[1])); } catch { return true; }
    if (me.remoteDescription) me.addIceCandidate(c).catch(() => undefined);
    else early.push(c);
    return true;
  }
  if (p.length < 4) return true;
  const k = +p[1], n = +p[2];
  if (!(n > 0 && n <= 20 && k >= 0 && k < n)) return true;
  if (parts.length !== n) parts = new Array<string>(n).fill("");
  parts[k] = p[3];
  if (parts.some((x) => !x)) return true;
  let sdp: string;
  try { sdp = dec(parts.join("")); } catch { parts = []; return true; }
  parts = [];
  const answer = p[0] === "RTCA";
  me.setRemoteDescription({ type: answer ? "answer" : "offer", sdp })
    .then(() => { for (const c of early) me.addIceCandidate(c).catch(() => undefined); early = []; })
    .then(() => answer ? undefined : me.createAnswer()
      .then((a) => me.setLocalDescription(a))
      .then(() => { if (pc === me && me.localDescription) sendSdp("RTCA", me.localDescription.sdp); }))
    .catch(() => stop());
  return true;
}

/** Send over the direct link if it is open. */
export function send(msg: string): boolean {
  if (!open()) return false;
  try { dc!.send(msg); return true; } catch { return false; }
}

function drop(): void { dc = null; }

export function stop(): void {
  if (dc) { dc.onopen = dc.onmessage = dc.onclose = null; try { dc.close(); } catch { /* closed */ } }
  if (pc) { pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null; try { pc.close(); } catch { /* closed */ } }
  dc = null; pc = null; parts = []; early = [];
}
