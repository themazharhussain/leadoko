import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { providerKeyBody, providerKeyParam, providerKeysReply, providerKeyView } from './provider-keys.js';
import { ProviderKeysService } from './provider-keys.service.js';

// The workspace's own Hunter, Anthropic and MillionVerifier keys. No route ever returns a key: only whether it is set,
// its last four characters, who added it and when. Members see that status; owners and admins change it.

@ApiTags('Provider keys')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('provider-keys')
@UseGuards(WorkspaceGuard)
export class ProviderKeysController {
  constructor(private readonly keys: ProviderKeysService) {}

  @Get()
  @ApiOperation({ summary: 'Which provider keys this workspace has set (never the keys themselves)' })
  @ApiOkResponse({ schema: apiSchema(providerKeysReply) })
  @ApiErrors(401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.keys.list(workspace);
  }

  @Put(':provider')
  @RequireRole('owner', 'admin')
  @ApiOperation({
    summary: 'Add or replace a provider key (owner or admin). The provider checks it before it is saved',
  })
  @ApiBody({ schema: apiSchema(providerKeyBody) })
  @ApiOkResponse({ schema: apiSchema(providerKeyView) })
  @ApiErrors(400, 401, 403, 404, 429, 502)
  set(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @RequestId() requestId: string,
    @Param('provider') provider: string,
    @Body() body: unknown
  ) {
    const { apiKey } = parseBody(providerKeyBody, body);
    return this.keys.set(workspace, parseProvider(provider), apiKey, { userId: viewer.userId, requestId });
  }

  @Delete(':provider')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Remove a provider key (owner or admin); the stored key is deleted at once' })
  @ApiOkResponse({ schema: apiSchema(providerKeyView) })
  @ApiErrors(401, 403, 404)
  remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @RequestId() requestId: string,
    @Param('provider') provider: string
  ) {
    return this.keys.remove(workspace, parseProvider(provider), { userId: viewer.userId, requestId });
  }
}

// An unknown provider name answers like any other thing that does not exist.
function parseProvider(value: string) {
  const parsed = providerKeyParam.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return parsed.data;
}
