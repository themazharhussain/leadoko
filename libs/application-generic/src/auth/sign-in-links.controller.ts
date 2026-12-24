import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { Public } from './public.decorator.js';
import { RequestId } from './request-context.js';
import { SignInLinksService } from './sign-in-links.service.js';

// Better Auth stores addresses lower-cased, so the lookup and the rate limit use the same form.
const email = z.string().trim().toLowerCase().pipe(z.email().max(254)).meta({ example: 'anna@acme.com' });
const callbackURL = z.string().min(1).max(2048).meta({
  description: 'Where the link lands once opened; must be on our app',
  example: 'https://www.example.com/interested',
});

const signInBody = z.object({ email, callbackURL });
// The name is cleaned like any typed name when the account is created (auth.ts personName).
const signUpBody = z.object({
  name: z.string().trim().min(1).max(200).meta({ example: 'Anna Smith' }),
  email,
  callbackURL,
});
// The same reply whatever happens next, so it never says whether an address has an account.
const linkReply = z.object({ status: z.literal(true) });

/** The sign-in and sign-up pages ask for their emailed link here (docs/sign-in.md). */
@ApiTags('Auth')
@Controller()
export class SignInLinksController {
  constructor(private readonly links: SignInLinksService) {}

  // Public on purpose: asking for a sign-in link is how a person without a session gets one. Rate limited.
  @Public()
  @Post('sign-in/link')
  @HttpCode(200)
  @ApiOperation({ summary: 'Email a sign-in link, or a "no account yet" note; the reply is the same either way' })
  @ApiBody({ schema: apiSchema(signInBody) })
  @ApiOkResponse({ schema: apiSchema(linkReply) })
  @ApiErrors(400)
  async signIn(@Body() body: unknown, @Req() request: FastifyRequest, @RequestId() requestId: string) {
    const link = parseBody(signInBody, body);
    await this.links.request({ intent: 'sign-in', ...link }, fromNodeHeaders(request.headers), request.ip, requestId);
    return { status: true as const };
  }

  // Public on purpose: signing up is how a person without an account gets one. Rate limited.
  @Public()
  @Post('sign-up/link')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Email a link that creates the account, or signs in to the one that exists; the reply is the same',
  })
  @ApiBody({ schema: apiSchema(signUpBody) })
  @ApiOkResponse({ schema: apiSchema(linkReply) })
  @ApiErrors(400)
  async signUp(@Body() body: unknown, @Req() request: FastifyRequest, @RequestId() requestId: string) {
    const link = parseBody(signUpBody, body);
    await this.links.request({ intent: 'sign-up', ...link }, fromNodeHeaders(request.headers), request.ip, requestId);
    return { status: true as const };
  }
}
