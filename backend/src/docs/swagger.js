const { EQUIPMENT_STATUSES } = require('../models/equipment.model');

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const ok = (description, schema) => ({ description, ...json(schema) });
const error = (description) => ok(description, ref('ApiError'));
const success = (data) => ({
  type: 'object',
  properties: { success: { type: 'boolean', example: true }, data },
});
const body = (schema) => ({ required: true, ...json(schema) });
const idParam = [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }];

const errors = {
  400: error('Invalid input'),
  401: error('Missing, invalid or expired token'),
  404: error('Equipment not found'),
  409: error('Email already registered'),
  429: error('Too many requests'),
};
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, errors[c]]));

const equipment = { tags: ['Equipment'] };
const auth = { tags: ['Auth'] };
const publicAuth = { ...auth, security: [] };

module.exports = {
  openapi: '3.0.0',
  info: {
    title: 'Equipment Tracker API',
    version: '1.0.0',
    description:
      'REST API for equipment. Changes are broadcast over Socket.IO as ' +
      'equipmentCreated, equipmentUpdated and equipmentDeleted.',
  },
  servers: [{ url: '/' }],
  security: [{ bearerAuth: [] }],

  paths: {
    '/api/auth/register': {
      post: {
        ...publicAuth,
        summary: 'Create an account',
        requestBody: body(ref('RegisterInput')),
        responses: { 201: ok('Account created', ref('Session')), ...pick(400, 409, 429) },
      },
    },
    '/api/auth/login': {
      post: {
        ...publicAuth,
        summary: 'Sign in',
        requestBody: body(ref('LoginInput')),
        responses: { 200: ok('Signed in', ref('Session')), ...pick(400, 401, 429) },
      },
    },
    '/api/auth/me': {
      get: {
        ...auth,
        summary: 'Current user',
        responses: { 200: ok('Current user', success(ref('User'))), ...pick(401) },
      },
    },
    '/api/auth/logout': {
      post: {
        ...auth,
        summary: 'Sign out (revokes the token)',
        responses: { 204: { description: 'Signed out' }, ...pick(401) },
      },
    },

    '/api/equipment': {
      get: {
        ...equipment,
        summary: 'List equipment (newest first)',
        parameters: [
          { in: 'query', name: 'status', schema: { type: 'string', enum: EQUIPMENT_STATUSES } },
          { in: 'query', name: 'type', schema: { type: 'string' } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
        ],
        responses: {
          200: ok('Equipment list', success({ type: 'array', items: ref('Equipment') })),
          ...pick(400, 401),
        },
      },
      post: {
        ...equipment,
        summary: 'Add equipment',
        requestBody: body(ref('EquipmentInput')),
        responses: { 201: ok('Created', success(ref('Equipment'))), ...pick(400, 401) },
      },
    },
    '/api/equipment/{id}': {
      parameters: idParam,
      get: {
        ...equipment,
        summary: 'Get equipment',
        responses: { 200: ok('Equipment', success(ref('Equipment'))), ...pick(400, 401, 404) },
      },
      put: {
        ...equipment,
        summary: 'Edit equipment',
        requestBody: body(ref('EquipmentInput')),
        responses: { 200: ok('Updated', success(ref('Equipment'))), ...pick(400, 401, 404) },
      },
      delete: {
        ...equipment,
        summary: 'Delete equipment',
        responses: { 204: { description: 'Deleted' }, ...pick(400, 401, 404) },
      },
    },
    '/api/equipment/{id}/status': {
      parameters: idParam,
      patch: {
        ...equipment,
        summary: 'Change status',
        requestBody: body({
          type: 'object',
          required: ['status'],
          properties: { status: { type: 'string', enum: EQUIPMENT_STATUSES } },
        }),
        responses: { 200: ok('Updated', success(ref('Equipment'))), ...pick(400, 401, 404) },
      },
    },
  },

  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Equipment: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string', example: 'Dell Latitude 7440' },
          type: { type: 'string', example: 'Laptop' },
          status: { type: 'string', enum: EQUIPMENT_STATUSES },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      EquipmentInput: {
        type: 'object',
        required: ['name', 'type', 'status'],
        properties: {
          name: { type: 'string', maxLength: 100 },
          type: { type: 'string', maxLength: 50 },
          status: { type: 'string', enum: EQUIPMENT_STATUSES },
        },
      },
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string', example: 'Jane Doe' },
          email: { type: 'string', format: 'email' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterInput: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', maxLength: 60 },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8, maxLength: 72 },
        },
      },
      LoginInput: {
        type: 'object',
        required: ['email', 'password'],
        properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } },
      },
      Session: success({
        type: 'object',
        properties: { token: { type: 'string' }, user: ref('User') },
      }),
      ApiError: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: { field: { type: 'string' }, message: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};
