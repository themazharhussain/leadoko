import { applyDecorators } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  ApiQuery,
  ApiResponse,
  DocumentBuilder,
  type OpenAPIObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { z } from 'zod';
import type { Auth } from '../auth/auth.js';
import { ALLOWED_AUTH_ROUTES, AUTH_BASE_PATH } from '../auth/auth-routes.js';
import type { AppConfig } from '../config/config.js';

/** The same zod schema that validates a request, as an OpenAPI schema, so the docs can never disagree with it. */
export function apiSchema(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as SchemaObject;
}

// Every error reply has this shape (libs/application-generic/src/errors/http-error.filter.ts).
const errorReply = z.object({
  code: z.string().meta({ example: 'NOT_FOUND' }),
  message: z.string().meta({ example: 'We could not find that.' }),
  requestId: z.string().meta({ example: '1e511b72-25fc-47a8-944e-031887859acc' }),
});

/** Documents every query parameter of a zod object schema, from the same schema that validates the query. */
export function ApiQueryFrom(schema: z.ZodObject): MethodDecorator {
  const json = z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input' }) as SchemaObject;
  const required = new Set(json.required ?? []);
  return applyDecorators(
    ...Object.entries(json.properties ?? {}).map(([name, property]) =>
      ApiQuery({ name, required: required.has(name), schema: property as SchemaObject })
    )
  );
}

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'Details missing or not valid',
  401: 'Not signed in',
  403: 'Signed in, but not allowed (role, or a cross-site request)',
  404: 'Not found, or not in your workspace (both answer the same)',
  409: 'Already connected to another Leadoko account, or a limit is reached',
  429: 'Too many attempts; wait and try again',
  502: "The email provider's server could not be reached",
  503: 'A paid service is switched off or unavailable just now',
};

/** Documents the error replies a route can give, all with the shared error shape. */
export function ApiErrors(...statuses: (keyof typeof ERROR_DESCRIPTIONS)[]): MethodDecorator {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, description: ERROR_DESCRIPTIONS[status], schema: apiSchema(errorReply) })
    )
  );
}

/**
 * Serves the API docs at /SWAGGER_PATH when SWAGGER_ENABLED is true. Production refuses that setting, because a
 * public map of every route helps attackers more than customers.
 */
export async function setupApiDocs(app: NestFastifyApplication, auth: Auth, config: AppConfig): Promise<boolean> {
  // Config refuses SWAGGER_ENABLED in production, so this is only ever true locally or on the dev server.
  if (!config.SWAGGER_ENABLED) return false;

  const base = new DocumentBuilder()
    .setTitle('Leadoko API')
    .setDescription(
      'Sign in through POST /api/v1/sign-in/link (or sign up through /api/v1/sign-up/link) and open the emailed ' +
        `link (${AUTH_BASE_PATH}/magic-link/verify); then every request carries the session cookie. ` +
        'Customer routes also take x-workspace-id; it is a choice, and membership is always checked.'
    )
    .addCookieAuth('leadoko.session_token')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-workspace-id' }, 'workspace')
    .build();

  const document = SwaggerModule.createDocument(app, base);
  mergeAuthRoutes(document, await auth.api.generateOpenAPISchema());

  SwaggerModule.setup(config.SWAGGER_PATH, app, document);
  return true;
}

type AuthSchema = { paths?: Record<string, unknown>; components?: { schemas?: Record<string, unknown> } };

// Better Auth describes every route it has; we list only the ones Leadoko uses (auth-routes.ts), each with only
// its allowed method, so the docs show exactly what works. Its paths come without the AUTH_BASE_PATH prefix.
function mergeAuthRoutes(document: OpenAPIObject, authSchema: AuthSchema): void {
  for (const route of ALLOWED_AUTH_ROUTES) {
    const operations = authSchema.paths?.[route.path] as Record<string, { tags?: string[] }> | undefined;
    const operation = operations?.[route.method.toLowerCase()];
    if (!operation) continue;
    operation.tags = ['Auth'];
    document.paths[`${AUTH_BASE_PATH}${route.path}`] = {
      [route.method.toLowerCase()]: operation,
    } as OpenAPIObject['paths'][string];
  }
  document.components ??= {};
  document.components.schemas = { ...(authSchema.components?.schemas ?? {}), ...document.components.schemas } as Record<
    string,
    SchemaObject
  >;
}
