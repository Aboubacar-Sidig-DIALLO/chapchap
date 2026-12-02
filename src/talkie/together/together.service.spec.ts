import {
  LEAD_MS,
  MAX_REACTIONS_PER_WINDOW,
  MOMENT_SPACING_MS,
  REACTION_WINDOW_MS,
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
