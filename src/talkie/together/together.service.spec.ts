import {
  LEAD_MS,
  MAX_REACTIONS_PER_WINDOW,
  MAX_SEEKS_PER_WINDOW,
  MOMENT_SPACING_MS,
  REACTION_WINDOW_MS,
  SEEK_WINDOW_MS,
  TOGGLE_COOLDOWN_MS,
} from './together.constants';
import { TogetherService } from './together.service';

const key = 'group:famille';
const ana = { id: 'ana', name: 'Ana' };
const bob = { id: 'bob', name: 'Bob' };
const input = { messageId: 'm1', durationMs: 20_000, quietUserIds: [] };

describe('TogetherService', () => {
  let service: TogetherService;

  beforeEach(() => {
    service = new TogetherService();
  });

  it('lance une seule écoute à la fois, après le décompte', () => {
    const listening = service.start(key, { ...input, by: ana }, 1000);
    expect(listening?.startsAt).toBe(1000 + LEAD_MS);
    expect(service.start(key, { ...input, by: bob }, 1000)).toBeNull();
    expect(service.current(key)).toBe(listening);
  });

  it("ne clôt que l'écoute en cours", () => {
    const listening = service.start(key, { ...input, by: ana })!;
    expect(service.end(key, 'autre')).toBeNull();
    expect(service.end(key, listening.id)).toBe(listening);
    expect(service.current(key)).toBeNull();
  });

  it('borne la position au vocal', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    expect(service.positionAt(listening, LEAD_MS - 500)).toBe(0);
    expect(service.positionAt(listening, LEAD_MS + 1500)).toBe(1500);
    expect(service.positionAt(listening, LEAD_MS + 99_000)).toBe(20_000);
  });

  it('fige le vocal en pause, puis repart du même endroit pour tous', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    const pausedAt = LEAD_MS + 5_000;
    expect(service.togglePause(listening, pausedAt)).toBe(true);
    expect(listening.pausedElapsedMs).toBe(5_000);
    // Le temps passe : la position ne bouge plus.
    expect(service.positionAt(listening, pausedAt + 60_000)).toBe(5_000);

    const resumedAt = pausedAt + 60_000;
    expect(service.togglePause(listening, resumedAt)).toBe(true);
    expect(listening.pausedElapsedMs).toBeNull();
    expect(listening.startsAt).toBe(resumedAt - 5_000);
    expect(service.positionAt(listening, resumedAt + 1_000)).toBe(6_000);
  });

  it('se met en pause pendant le décompte, sans le perdre', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    expect(service.togglePause(listening, 1_000)).toBe(true);
    expect(listening.pausedElapsedMs).toBe(1_000 - LEAD_MS);
    expect(service.positionAt(listening, 9_000)).toBe(0);
    service.togglePause(listening, 9_000);
    expect(listening.startsAt).toBe(9_000 + LEAD_MS - 1_000);
  });

  it('ignore un double appui et un vocal déjà fini', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    expect(service.togglePause(listening, LEAD_MS + 1_000)).toBe(true);
    expect(
      service.togglePause(listening, LEAD_MS + 1_000 + TOGGLE_COOLDOWN_MS - 1),
    ).toBe(false);
    expect(listening.pausedElapsedMs).toBe(1_000);

    const other = service.start('group:amis', { ...input, by: bob }, 0)!;
    expect(service.togglePause(other, LEAD_MS + 20_000)).toBe(false);
    expect(other.pausedElapsedMs).toBeNull();
  });

  it('revient en arrière pour tous, en lecture comme en pause', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    const now = LEAD_MS + 12_000;
    expect(service.seek(listening, 4_000, now)).toBe(true);
    expect(service.positionAt(listening, now + 500)).toBe(4_500);

    service.togglePause(listening, now + 1_000);
    expect(service.seek(listening, 1_000, now + 2_000)).toBe(true);
    expect(listening.pausedElapsedMs).toBe(1_000);
    // Borné au vocal.
    service.seek(listening, -5_000, now + 3_000);
    expect(listening.pausedElapsedMs).toBe(0);
    service.seek(listening, 99_000, now + 4_000);
    expect(listening.pausedElapsedMs).toBe(20_000);
  });

  it('limite le débit des déplacements', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    for (let i = 0; i < MAX_SEEKS_PER_WINDOW; i++) {
      expect(service.seek(listening, 1_000, 100)).toBe(true);
    }
    expect(service.seek(listening, 2_000, 100)).toBe(false);
    expect(service.seek(listening, 2_000, 100 + SEEK_WINDOW_MS)).toBe(true);
  });

  it('limite le débit des réactions de chacun', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    for (let i = 0; i < MAX_REACTIONS_PER_WINDOW; i++) {
      expect(service.allowReaction(listening, bob.id, 100)).toBe(true);
    }
    expect(service.allowReaction(listening, bob.id, 100)).toBe(false);
    // Les autres ne sont pas pénalisés, et la fenêtre finit par passer.
    expect(service.allowReaction(listening, ana.id, 100)).toBe(true);
    expect(
      service.allowReaction(listening, bob.id, 100 + REACTION_WINDOW_MS),
    ).toBe(true);
  });

  it('garde un moment par rafale, arrondi, jamais pendant le décompte', () => {
    const listening = service.start(key, { ...input, by: ana }, 0)!;
    expect(service.momentToKeep(listening, bob.id, 0)).toBeNull();
    expect(service.momentToKeep(listening, bob.id, 4_249)).toBe(4_200);
    expect(
      service.momentToKeep(listening, bob.id, 4_249 + MOMENT_SPACING_MS - 1),
    ).toBeNull();
    expect(
      service.momentToKeep(listening, bob.id, 4_249 + MOMENT_SPACING_MS),
    ).toBe(7_200);
    expect(service.momentToKeep(listening, ana.id, 5_000)).toBe(5_000);
  });
});
