import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import {
  Controller,
  Get,
  Header,
  Headers,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import type { Response } from 'express';
import { parseByteRange } from '../attachments/byte-range';
import { GroupVoicesService } from './group-voices.service';

@Controller('friend-notes')
export class FriendNotesController {
  constructor(private readonly groupVoices: GroupVoicesService) {}

  /**
   * `GET /friend-notes/:voice` : le vocal joint à une demande d'ami.
   *
   * Public, comme une présentation de groupe : le nom, aléatoire (UUID),
   * sert de clé d'accès. Il n'est communiqué qu'aux deux personnes de la
   * demande, par les listes authentifiées. Les requêtes partielles (`Range`)
   * permettent de l'écouter sur Safari, qui n'envoie pas le cookie de session
   * avec la balise audio.
   */
  @Get(':voice')
  @AllowAnonymous()
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=3600')
  @Header('Accept-Ranges', 'bytes')
  async download(
    @Param('voice') name: string,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') rangeHeader?: string,
  ): Promise<StreamableFile> {
    const voice = this.groupVoices.findFriendNote(name);
    const size = voice
      ? await stat(voice.path).then(
          (stats) => stats.size,
          () => null,
        )
      : null;
    if (!voice || size === null) {
      throw new NotFoundException('Message vocal introuvable');
    }

    const range = parseByteRange(rangeHeader, size);
    if (range === null) {
      res.setHeader('Content-Range', `bytes */${size}`);
      throw new HttpException(
        'Plage demandée invalide',
        HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
      );
    }
    if (range) {
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader(
        'Content-Range',
        `bytes ${range.start}-${range.end}/${size}`,
      );
    }

    return new StreamableFile(createReadStream(voice.path, range), {
      type: voice.mimeType,
      length: range ? range.end - range.start + 1 : size,
      disposition: 'inline',
    });
  }
}
