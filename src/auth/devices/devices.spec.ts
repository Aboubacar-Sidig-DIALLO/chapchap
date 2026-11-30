import { EventEmitter } from 'node:events';
import { describeDevice } from '../device-label';
import { sessionActivity, type TrackedSocket } from '../session-activity';
import { cityFrom } from './session-hooks';

jest.mock('../../database/prisma', () => ({
  prisma: { session: { updateMany: jest.fn().mockResolvedValue({}) } },
}));

/** Une connexion Socket.io réduite à ce dont le suivi a besoin. */
function fakeSocket() {
  const socket = Object.assign(new EventEmitter(), {
    disconnect: jest.fn(),
  });
  socket.disconnect.mockImplementation(() => socket.emit('disconnect'));
  const emit = jest.spyOn(socket, 'emit');
  return {
    socket: socket as unknown as TrackedSocket,
    emit,
    disconnect: socket.disconnect,
    /** Le navigateur ferme la connexion. */
    close: () => socket.emit('disconnect'),
  };
}

describe('describeDevice (appareils connectés)', () => {
  it('nomme un téléphone ou une tablette par l’appareil', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toEqual({ kind: 'phone', label: 'iPhone' });
    expect(
      describeDevice(
        'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toEqual({ kind: 'tablet', label: 'Tablette Android' });
  });

  it('nomme un ordinateur par son navigateur et son système', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toEqual({ kind: 'computer', label: 'Chrome · Windows' });
  });
});

describe('cityFrom (ville donnée par le proxy)', () => {
  it('décode, nettoie, et ignore une valeur vide', () => {
    expect(cityFrom('Saint-%C3%89tienne')).toBe('Saint-Étienne');
    expect(cityFrom('  Paris ')).toBe('Paris');
    expect(cityFrom('%E0%A4%A')).toBe('%E0%A4%A');
    expect(cityFrom('   ')).toBeNull();
    expect(cityFrom(null)).toBeNull();
  });
});

describe('sessionActivity (connexions temps réel par session)', () => {
  it('voit une session en ligne tant qu’une de ses connexions est ouverte', () => {
    const first = fakeSocket();
    const second = fakeSocket();
    sessionActivity.track('s1', first.socket);
    sessionActivity.track('s1', second.socket);

    first.close();
    expect(sessionActivity.isOnline('s1')).toBe(true);
    second.close();
    expect(sessionActivity.isOnline('s1')).toBe(false);
  });

  it('ferme aussitôt les connexions d’une session supprimée, et elles seules', () => {
    const lost = fakeSocket();
    const other = fakeSocket();
    sessionActivity.track('lost-phone', lost.socket);
    sessionActivity.track('laptop', other.socket);

    sessionActivity.end('lost-phone');

    expect(lost.emit).toHaveBeenCalledWith('session:ended');
    expect(lost.disconnect).toHaveBeenCalledWith(true);
    expect(sessionActivity.isOnline('lost-phone')).toBe(false);
    expect(other.disconnect).not.toHaveBeenCalled();
    expect(sessionActivity.isOnline('laptop')).toBe(true);
  });
});
