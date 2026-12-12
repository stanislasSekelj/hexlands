import { useState } from 'react';
import { bell, getVolumes, setVolume, type Volumes } from '../sound';

/**
 * The sound settings, written into the ledger under its tools: how loud the
 * music and the effects play, and whether the ambient hum runs under the music.
 */
export function SoundSettings({
  muted,
  droneOn,
  onDrone,
}: {
  muted: boolean;
  droneOn: boolean;
  onDrone: (on: boolean) => void;
}) {
  const [v, setV] = useState<Volumes>(getVolumes);
  const change = (kind: keyof Volumes, value: number) => {
    setVolume(kind, value);
    setV(getVolumes());
  };
  const rows: { kind: keyof Volumes; label: string }[] = [
    { kind: 'music', label: 'Music' },
    { kind: 'sfx', label: 'Effects' },
  ];
  return (
    <section className="sound-settings" aria-label="Sound settings">
      {muted && <p className="faded">Sound is off. Ring the bell above to turn it back on.</p>}
      {rows.map(({ kind, label }) => (
        <label key={kind} className="volume-row">
          <span>{label}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={v[kind]}
            disabled={muted}
            onChange={(e) => change(kind, Number(e.target.value))}
            // Let go of the effects slider and hear how loud they now are.
            onPointerUp={kind === 'sfx' ? () => bell() : undefined}
            onKeyUp={kind === 'sfx' ? () => bell() : undefined}
          />
          <span className="volume-value">{Math.round(v[kind] * 100)}</span>
        </label>
      ))}
      <label className="volume-row hum-row">
        <input type="checkbox" checked={droneOn} disabled={muted} onChange={(e) => onDrone(e.target.checked)} />
        <span>Ambient hum under the music</span>
      </label>
    </section>
  );
}
