import { AttachmentsService } from './attachments.service';

// Copier un fichier qui n'existe pas : rien à écrire sur le disque.
jest.mock('node:fs/promises', () => ({
  ...jest.requireActual<object>('node:fs/promises'),
  copyFile: jest.fn().mockResolvedValue(undefined),
}));

/** Un fichier tel que Multer le remet au contrôleur, sans rien sur le disque. */
function upload(id: string): Express.Multer.File {
  return {
    filename: id,
    originalname: 'vocal.webm',
    mimetype: 'audio/webm',
    size: 1,
    path: `/tmp/${id}`,
  } as Express.Multer.File;
}

describe('AttachmentsService', () => {
  let service: AttachmentsService;

  beforeEach(() => {
    service = new AttachmentsService();
  });

  describe('claim (une pièce jointe désignée par un client)', () => {
    it('ne la rend qu’à celui qui l’a envoyée', () => {
      service.register(upload('v1'), 'alice');

      expect(service.claim('v1', 'alice')?.attachment.id).toBe('v1');
      expect(service.claim('v1', 'bob')).toBeUndefined();
      expect(service.resolve(['v1'], 'bob')).toBeNull();
      expect(service.claim(42, 'alice')).toBeUndefined();
    });

    it('ne rend jamais une copie faite par le serveur', async () => {
      const original = service.register(upload('v1'), 'alice');

      const copy = await service.duplicate(original);
      expect(service.claim(copy.id, 'alice')).toBeUndefined();
    });
  });

  describe('redeem (ticket de vue unique)', () => {
    it('ne sert qu’une fois, et qu’à son destinataire', () => {
      service.register(upload('v1'), 'alice');
      const ticket = service.issueTicket('v1', 'bob', 60_000);

      expect(service.redeem(ticket, 'carol')).toBeUndefined();
      expect(service.redeem(ticket, 'bob')?.attachment.id).toBe('v1');
      expect(service.redeem(ticket, 'bob')).toBeUndefined();
    });

    it('refuse un ticket expiré', () => {
      service.register(upload('v1'), 'alice');
      const ticket = service.issueTicket('v1', 'bob', -1);

      expect(service.redeem(ticket, 'bob')).toBeUndefined();
    });
  });
});
