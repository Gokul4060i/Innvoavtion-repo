import { z } from 'zod';
import { createSchemas } from '@brightnest/shared';

// Same rules as the website's forms (packages/shared/src/validation.js).
export const schemas = createSchemas({ string: z.string, object: z.object, literal: z.literal, boolean: z.boolean, number: z.number });
