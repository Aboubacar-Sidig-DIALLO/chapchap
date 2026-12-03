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

@Controller('group-voices')
export class GroupVoicesController {
  constructor(private readonly groupVoices: GroupVoicesService) {}

  /**
   * `GET /group-voices/:voice` : la présentation vocale d'un groupe.
   *
   * Public, comme sa photo : le nom, aléatoire (UUID), sert de clé d'accès et
   * n'est communiqué qu'aux membres et aux invités. Il ne change jamais de
   * contenu : le navigateur peut le garder en cache indéfiniment. Les
   * requêtes partielles (`Range`) permettent de l'écouter sur Safari.
   */
  @Get(':voice')
  @AllowAnonymous()
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Accept-Ranges', 'bytes')
  async download(
    @Param('voice') name: string,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') rangeHeader?: string,
  ): Promise<StreamableFile> {
    const voice = this.groupVoices.find(name);
    const size = voice
      ? await stat(voice.path).then(
          (stats) => stats.size,
          () => null,
        )
      : null;
    if (!voice || size === null) {
      throw new NotFoundException('Présentation vocale introuvable');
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
