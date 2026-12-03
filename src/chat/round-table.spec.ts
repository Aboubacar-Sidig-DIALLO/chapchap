import { ConversationStore } from './conversation-store';
import { parseMessageDraft } from './message-draft';
import { parseRoundTableReply, parseRoundTableRequest } from './round-table';

const lea = { id: 'lea', name: 'Léa' };
const tom = { id: 'tom', name: 'Tom' };
const sami = { id: 'sami', name: 'Sami' };

function voice(id: string, durationMs = 4000) {
  return {
    id,
    name: 'vocal.webm',
    mimeType: 'audio/webm',
    size: 1,
    url: `/attachments/${id}`,
    voice: { durationMs, waveform: [10, 40, 20] },
  };
}

/** Une réponse vocale. */
function spoken(id: string) {
  return { voice: voice(id) };
}

/** Léa pose sa question au groupe (Tom et Sami). */
function askGroup(store: ConversationStore) {
  return store.addMessage(
    {
      id: 'q1',
      author: lea,
      content: '',
      attachments: [voice('question')],
      createdAt: new Date().toISOString(),
    },
    {
      recipientIds: [tom.id, sami.id],
      roundTable: { question: 'Ta meilleure nouvelle ?' },
    },
  ).message;
}

describe('Tour de table', () => {
  describe('la question', () => {
    it('accepte une question écrite, nettoyée, ou aucune', () => {
      expect(parseRoundTableRequest(undefined)).toEqual({
        ok: true,
        roundTable: null,
      });
      expect(parseRoundTableRequest(true)).toEqual({
        ok: true,
        roundTable: { question: null },
      });
      expect(
        parseRoundTableRequest({ question: '  Ta   meilleure nouvelle ?  ' }),
      ).toEqual({
        ok: true,
        roundTable: { question: 'Ta meilleure nouvelle ?' },
      });
      expect(parseRoundTableRequest({ question: 'x'.repeat(121) }).ok).toBe(
        false,
      );
      expect(parseRoundTableRequest({ question: 42 }).ok).toBe(false);
    });

    it('se pose écrite ou dite — jamais les deux, jamais vide', () => {
      const none = () => [];
      const resolve = () => [voice('v')];
      const question = { question: 'Ton plan pour ce week-end ?' };

      // Écrite.
      expect(parseMessageDraft({ roundTable: question }, none)).toMatchObject({
        ok: true,
        attachments: [],
        roundTable: question,
      });
      // Dite.
      expect(
        parseMessageDraft({ attachmentIds: ['v'], roundTable: true }, resolve)
          .ok,
      ).toBe(true);
      // Les deux à la fois : c'est l'une ou l'autre.
      expect(
        parseMessageDraft(
          { attachmentIds: ['v'], roundTable: question },
          resolve,
        ).ok,
      ).toBe(false);
      // Ni l'une ni l'autre : rien à demander.
      expect(parseMessageDraft({ roundTable: true }, none).ok).toBe(false);
      // Une photo n'est pas une question.
      const photo = () => [{ ...voice('p'), voice: undefined }];
      expect(
        parseMessageDraft({ attachmentIds: ['p'], roundTable: question }, photo)
          .ok,
      ).toBe(false);
    });

    it('se dit en 2 minutes au plus, comme les réponses', () => {
      const twoMinutes = () => [voice('v', 2 * 60 * 1000)];
      const tooLong = () => [voice('v', 2 * 60 * 1000 + 1)];
      expect(
        parseMessageDraft(
          { attachmentIds: ['v'], roundTable: true },
          twoMinutes,
        ).ok,
      ).toBe(true);
      expect(
        parseMessageDraft({ attachmentIds: ['v'], roundTable: true }, tooLong)
          .ok,
      ).toBe(false);
      expect(parseRoundTableReply({ attachmentId: 'v' }, tooLong).ok).toBe(
        false,
      );
    });

    it('n’accepte aucune autre option', () => {
      const resolve = () => [voice('v')];
      for (const option of [
        { important: true },
        { together: true },
        { viewOnce: true },
        { content: 'Et toi ?' },
      ]) {
        expect(
          parseMessageDraft(
            { attachmentIds: ['v'], roundTable: true, ...option },
            resolve,
          ).ok,
        ).toBe(false);
      }
    });
  });

  describe('les réponses', () => {
    it('restent cachées tant qu’on n’a pas répondu soi-même', () => {
      const store = new ConversationStore();
      askGroup(store);
      expect(store.answerRoundTable('q1', tom, spoken('tom-answer')).ok).toBe(
        true,
      );

      // Sami voit qu'une réponse l'attend, jamais son vocal.
      const [forSami] = store.historyFor(sami.id);
      expect(forSami.roundTable?.answers).toHaveLength(1);
      expect(forSami.roundTable?.answers[0].voice).toBeUndefined();
      expect(forSami.roundTable?.answers[0].durationMs).toBe(4000);
      // Pas même l'auteure de la question, tant qu'elle n'a pas répondu.
      expect(store.historyFor(lea.id)[0].roundTable?.answers[0].voice).toBe(
        undefined,
      );
      // Le message stocké, lui, n'en contient jamais : rien ne fuit par mégarde.
      expect(store.find('q1')?.roundTable?.answers[0].voice).toBeUndefined();
    });

    it('se découvrent toutes en répondant', () => {
      const store = new ConversationStore();
      askGroup(store);
      store.answerRoundTable('q1', tom, spoken('tom-answer'));
      store.answerRoundTable('q1', sami, spoken('sami-answer'));

      const answers = store.historyFor(sami.id)[0].roundTable?.answers ?? [];
      expect(answers.map((answer) => answer.voice?.id)).toEqual([
        'tom-answer',
        'sami-answer',
      ]);
    });

    it('une seule réponse par personne', () => {
      const store = new ConversationStore();
      askGroup(store);
      store.answerRoundTable('q1', tom, spoken('tom-answer'));
      expect(
        store.answerRoundTable('q1', tom, { text: 'Encore moi' }),
      ).toMatchObject({ ok: false });
    });

    it('s’écrivent aussi, et restent tout autant cachées', () => {
      const store = new ConversationStore();
      askGroup(store);
      store.answerRoundTable('q1', tom, { text: 'J’ai eu mon permis !' });

      const [sealed] = store.historyFor(sami.id);
      expect(sealed.roundTable?.answers[0]).toMatchObject({ kind: 'text' });
      expect(sealed.roundTable?.answers[0].text).toBeUndefined();

      store.answerRoundTable('q1', sami, spoken('sami-answer'));
      const [open] = store.historyFor(sami.id);
      expect(
        open.roundTable?.answers.map(
          (answer) => answer.text ?? answer.voice?.id,
        ),
      ).toEqual(['J’ai eu mon permis !', 'sami-answer']);
    });

    it('un vocal ou un texte, jamais les deux ni rien', () => {
      const resolve = (ids: unknown[]) =>
        ids[0] === 'v' ? [voice('v')] : [{ ...voice('p'), voice: undefined }];
      expect(parseRoundTableReply({ attachmentId: 'v' }, resolve).ok).toBe(
        true,
      );
      expect(parseRoundTableReply({ text: '  Super  ' }, resolve)).toEqual({
        ok: true,
        reply: { text: 'Super' },
      });
      for (const payload of [
        {},
        { attachmentId: 'v', text: 'Et ça' },
        { text: '   ' },
        { text: 'x'.repeat(501) },
        { attachmentId: 'photo' },
      ]) {
        expect(parseRoundTableReply(payload, resolve).ok).toBe(false);
      }
    });

    it('disparaissent avec le message (fichiers compris)', () => {
      const store = new ConversationStore();
      askGroup(store);
      store.answerRoundTable('q1', tom, spoken('tom-answer'));

      const deleted = store.deleteMessage('q1', lea);
      expect(deleted?.attachments.map((item) => item.id)).toEqual([
        'question',
        'tom-answer',
      ]);
      expect(store.find('q1')?.roundTable).toBeUndefined();
      expect(store.answerRoundTable('q1', sami, spoken('late')).ok).toBe(false);
    });

    it('ne s’ajoutent pas à un message ordinaire', () => {
      const store = new ConversationStore();
      store.addMessage(
        {
          id: 'm1',
          author: lea,
          content: 'Salut',
          attachments: [],
          createdAt: new Date().toISOString(),
        },
        { recipientIds: [tom.id] },
      );
      expect(store.answerRoundTable('m1', tom, spoken('v')).ok).toBe(false);
    });
  });
});
