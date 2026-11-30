"use client";

import { useEffect, useMemo, useState } from "react";
import { Close } from "./icons";
import { KEYS } from "./store";

export const VOICE_KEY = KEYS.voice;

// Narrator voices for this preview. Samples are read aloud by the browser's own speech
// engine with each voice's pitch and pace, so they show the difference, not a studio voice.
export const VOICES = [
  { id: "rowan", name: "Rowan", traits: "Warm, Measured, Intimate", about: "A warm, low voice with an unhurried pace, suited to close, character-led scenes.", pitch: 0.9, rate: 0.95, fits: /romant|warm|tender|love|heart|cosy|cozy/i },
  { id: "marlow", name: "Marlow", traits: "Storyteller, Calm, Mature", about: "A calm, resonant narrator who lets tension build without rushing it.", pitch: 0.8, rate: 0.9, fits: /tense|eerie|dark|thrill|horror|grim|myster|suspense/i },
  { id: "theo", name: "Theo", traits: "Clear, Steady, Thoughtful", about: "A clear mid-range voice with even, controlled delivery for detailed plots.", pitch: 1.0, rate: 1.0, fits: /drama|serious|thought|quiet/i },
  { id: "juno", name: "Juno", traits: "Bright, Quick, Youthful", about: "A bright, quick voice with energy for action and coming-of-age stories.", pitch: 1.2, rate: 1.08, fits: /epic|action|hero|adventure|young|fast/i },
  { id: "ines", name: "Ines", traits: "Soft, Gentle, Even", about: "A soft, even voice for reflective and emotional chapters.", pitch: 1.1, rate: 0.92, fits: /sad|gentle|soft|emotional/i },
  { id: "cass", name: "Cass", traits: "Dry, Wry, Confident", about: "A dry, confident delivery that suits sharp dialogue and dark humour.", pitch: 1.0, rate: 1.05, fits: /wit|wry|sarcas|sharp/i },
  { id: "bram", name: "Bram", traits: "Deep, Grave, Commanding", about: "A deep, grave voice for high stakes, power and menace.", pitch: 0.7, rate: 0.88, fits: /power|war|empire|villain|menace/i },
  { id: "pia", name: "Pia", traits: "Lively, Playful, Warm", about: "A lively, playful voice for comedy and light romance.", pitch: 1.25, rate: 1.1, fits: /funny|comic|comedy|light|playful/i },
];

// The voice that best fits the tone the writer gave, then three more.
export function recommended(tone) {
  const top = VOICES.find((v) => v.fits.test(tone || "")) || VOICES[0];
  return [top, ...VOICES.filter((v) => v !== top).slice(0, 3)];
}

const Wave = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
    <path d="M6 13v6M10 9v14M14 12v8M18 6v20M22 11v10M26 14v4" />
  </svg>
);
const Play = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>;
const StopSq = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>;

function useEscape(onClose) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
}

/* Step 1: after Publish, the offer to add a narrator voice. */
export function AddVoiceIntro({ onContinue, onBack }) {
  useEscape(onBack);
  return (
    <div className="voice-bg">
      <div className="voice-card intro" role="dialog" aria-modal="true" aria-labelledby="voice-intro-title">
        <button type="button" className="voice-x" aria-label="Close" onClick={onBack}><Close /></button>
        <span className="voice-orb"><Wave /></span>
        <h2 id="voice-intro-title">Add voice to your series</h2>
        <p className="voice-sub">Choose a voice to bring your story to listeners</p>
        <button type="button" className="voice-primary" autoFocus onClick={onContinue}>Continue to add voice</button>
        <button type="button" className="voice-secondary" onClick={onBack}>Back</button>
      </div>
    </div>
  );
}

/* Step 2: pick the narrator. The opening of the episode is shown, and each play button reads it. */
export function SelectVoice({ excerpt, tone, onBack, onClose, onConfirm, onNotice }) {
  useEscape(onClose);
  const [tab, setTab] = useState("rec");
  const [chosen, setChosen] = useState(null);
  const [playing, setPlaying] = useState(null);
  const rec = useMemo(() => recommended(tone), [tone]);
  const list = tab === "rec" ? rec : VOICES;
  const sample = excerpt.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ") || "Here is how your story will sound.";

  useEffect(() => () => { try { window.speechSynthesis?.cancel(); } catch {} }, []);

  const play = (v) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") { onNotice("Voice samples need a browser that can read text aloud."); return; }
    synth.cancel();
    if (playing === v.id) { setPlaying(null); return; }
    const u = new SpeechSynthesisUtterance(sample);
    const en = synth.getVoices().filter((x) => /^en/i.test(x.lang));
    if (en.length) u.voice = en[VOICES.indexOf(v) % en.length];
    u.pitch = v.pitch; u.rate = v.rate;
    u.onend = () => setPlaying((p) => (p === v.id ? null : p));
    u.onerror = () => setPlaying((p) => (p === v.id ? null : p));
    setPlaying(v.id);
    synth.speak(u);
  };

  return (
    <div className="voice-bg">
      <div className="voice-card select" role="dialog" aria-modal="true" aria-labelledby="voice-select-title">
        <div className="voice-top">
          <h2 id="voice-select-title">Select a voice for your series</h2>
          <button type="button" className="voice-x static" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="voice-excerpt-wrap"><p className="voice-excerpt">{excerpt}</p></div>
        <div className="voice-tabs" role="tablist" aria-label="Voices">
          {[["rec", "Recommended"], ["all", "All"]].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <ul className="voice-list" role="radiogroup" aria-label="Narrator voice">
          {list.map((v, i) => (
            <li key={v.id} className={"voice-row" + (chosen === v.id ? " on" : "")}>
              <button type="button" role="radio" aria-checked={chosen === v.id} className="voice-pick" onClick={() => setChosen(v.id)}>
                <span className="voice-radio" aria-hidden="true" />
                <span className="voice-info">
                  <span className="voice-name">{v.name} {v.traits}{tab === "rec" && i === 0 && <span className="top-pick">TOP PICK</span>}</span>
                  <span className="voice-about">{v.about}</span>
                </span>
              </button>
              <button type="button" className="voice-play" aria-label={playing === v.id ? `Stop ${v.name}` : `Play a sample of ${v.name}`} onClick={() => play(v)}>
                {playing === v.id ? <StopSq /> : <Play />}
              </button>
            </li>
          ))}
        </ul>
        <div className="voice-foot">
          <button type="button" className="voice-secondary" onClick={onBack}>Back</button>
          <button type="button" className="voice-confirm" disabled={!chosen} onClick={() => onConfirm(VOICES.find((v) => v.id === chosen))}>Confirm voice</button>
        </div>
      </div>
    </div>
  );
}
