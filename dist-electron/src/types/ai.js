"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PATCH_OP_KINDS = exports.AI_THINKING_OPTIONS = exports.AI_MODEL_OPTIONS = exports.DEFAULT_AI_MODEL = void 0;
exports.DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
exports.AI_MODEL_OPTIONS = [
    {
        id: 'gemini-3.5-flash-lite',
        label: 'gemini-3.5-flash-lite',
        description: 'Fast default (~1-2s structured output)',
    },
    {
        id: 'gemini-helium',
        label: 'gemini-helium',
        description: 'Deeper schema reasoning (slower)',
    },
];
exports.AI_THINKING_OPTIONS = [
    { id: 'low', label: 'Fast' },
    { id: 'medium', label: 'Balanced' },
    { id: 'high', label: 'Deep' },
];
exports.PATCH_OP_KINDS = [
    'addTable',
    'addColumn',
    'modifyColumn',
    'addForeignKey',
    'addIndex',
    'addView',
    'addQuery',
    'patchRows',
    'dropTable',
    'dropColumn',
    'deleteRows',
];
