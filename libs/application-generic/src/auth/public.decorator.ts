import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'leadoko:isPublic';

/**
 * Lets anonymous callers reach one route. Every route needs a session unless it has this.
 * Put it on methods only, with a one-line comment saying why an anonymous caller needs the route.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);
