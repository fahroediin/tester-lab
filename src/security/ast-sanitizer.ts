/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
/**
 * AST Code Sanitizer — Structural Defense Layer
 *
 * Parses TypeScript/JavaScript using Prettier's ESTree parser and walks the
 * syntax tree to reject obfuscation, aliasing, prototype traversal, computed
 * bracket indexing, unauthorized imports, and restricted URL literals.
 */
import * as tsPlugin from 'prettier/plugins/typescript';

interface AstNode {
  type?: string;
  name?: string;
  value?: unknown;
  raw?: string;
  cooked?: string;
  computed?: boolean;
  shorthand?: boolean;
  kind?: string;
  operator?: string;
  id?: AstNode | null;
  key?: AstNode | null;
  local?: AstNode | null;
  imported?: AstNode | null;
  callee?: AstNode | null;
  object?: AstNode | null;
  property?: AstNode | null;
  source?: AstNode | null;
  expression?: AstNode | null;
  left?: AstNode | null;
  right?: AstNode | null;
  arguments?: AstNode[];
  properties?: AstNode[];
  specifiers?: AstNode[];
  quasis?: AstNode[];
  expressions?: AstNode[];
  [key: string]: unknown;
}

const ALLOWED_MODULE_RE = /^@playwright(\/|$)/;
const RESTRICTED_URL_SCHEME_RE = /\b(file|view-source|chrome|chrome-extension|resource|jar|ftp):\/\//i;
const METADATA_HOST_RE = /\b(?:169\.254\.169\.254|metadata\.google\.internal|metadata\.goog|100\.100\.100\.200)\b|::ffff:a9fe:a9fe/i;

const FORBIDDEN_IDENTIFIERS = new Set([
  'process', 'global', 'globalThis', 'Buffer',
  'eval', 'Function', 'AsyncFunction', 'GeneratorFunction', 'AsyncGeneratorFunction',
  'Proxy', 'Reflect', 'WebAssembly', 'SharedArrayBuffer', 'Atomics',
  'Worker', 'MessageChannel', 'MessagePort', 'BroadcastChannel',
  'require', 'module', 'exports', '__dirname', '__filename',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Deno', 'Bun'
]);

const FORBIDDEN_PROPERTIES = new Set([
  'constructor', '__proto__', 'prototype', 'mainModule', 'binding', '_load',
  'getBuiltinModule', 'dlopen', 'env', 'cwd', 'argv', 'exit', 'kill',
  'exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'fork',
  'child_process', 'createRequire', 'getPrototypeOf', 'setPrototypeOf',
  'getOwnPropertyDescriptor', 'getOwnPropertyDescriptors', 'getOwnPropertyNames',
  'getOwnPropertySymbols', 'defineProperty', 'defineProperties',
  '__lookupGetter__', '__defineGetter__', '__lookupSetter__', '__defineSetter__',
  'prepareStackTrace', 'eval', 'Function',
  'process', 'global', 'globalThis', 'require', 'module', 'exports',
  'fs', 'readFileSync', 'readFile', 'writeFileSync', 'writeFile', 'readdirSync', 'unlinkSync', 'rmSync'
]);

const SKIP_TYPE_NODES = new Set([
  'TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSTypeParameterDeclaration',
  'TSTypeParameterInstantiation', 'TSTypeReference', 'TSTypeAnnotation',
  'TSIndexedAccessType', 'TSTypeLiteral', 'TSUnionType', 'TSIntersectionType',
  'TSFunctionType', 'TSArrayType', 'TSTupleType', 'TSMappedType',
  'TSConditionalType', 'TSImportType', 'TSTypeOperator', 'TSTypePredicate',
  'TSLiteralType', 'TSTypeQuery', 'TSDeclareFunction'
]);

const SKIP_CHILD_KEYS = new Set(['loc', 'range', 'parent', 'comments', 'tokens', 'typeAnnotation', 'typeParameters', 'returnType']);

function isAstNode(val: unknown): val is AstNode {
  return !!val && typeof val === 'object' && typeof (val as AstNode).type === 'string';
}

function unwrapTsExpr(node: AstNode | null | undefined): AstNode | null {
  let cur = node || null;
  while (cur && (cur.type === 'ParenthesizedExpression' || cur.type === 'TSAsExpression' || cur.type === 'TSTypeAssertion' || cur.type === 'TSSatisfiesExpression' || cur.type === 'TSNonNullExpression')) {
    cur = cur.expression || null;
  }
  return cur;
}

function tryEvalConstString(node: AstNode | null | undefined): string | null {
  const unwrapped = unwrapTsExpr(node);
  if (!unwrapped) return null;
  if (unwrapped.type === 'Literal' && typeof unwrapped.value === 'string') return unwrapped.value;
  if (unwrapped.type === 'TemplateLiteral' && Array.isArray(unwrapped.expressions) && unwrapped.expressions.length === 0) {
    return (unwrapped.quasis || []).map((q) => String(q.cooked ?? q.raw ?? '')).join('');
  }
  if (unwrapped.type === 'BinaryExpression' && unwrapped.operator === '+') {
    const l = tryEvalConstString(unwrapped.left);
    const r = tryEvalConstString(unwrapped.right);
    if (l !== null && r !== null) return l + r;
  }
  return null;
}

function checkStringSafety(text: string, violations: string[]): void {
  if (RESTRICTED_URL_SCHEME_RE.test(text) || METADATA_HOST_RE.test(text)) {
    violations.push('Access to restricted URL schemes or cloud metadata hosts is not allowed');
  }
}

function isAllowedRequireCall(node: AstNode): boolean {
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return false;
  if (!node.callee || node.callee.type !== 'Identifier' || node.callee.name !== 'require') return false;
  const args = Array.isArray(node.arguments) ? node.arguments : [];
  if (args.length !== 1 || !args[0]) return false;
  const arg = unwrapTsExpr(args[0]);
  return !!arg && arg.type === 'Literal' && typeof arg.value === 'string' && ALLOWED_MODULE_RE.test(arg.value);
}

function checkObjectPattern(node: AstNode, violations: string[], walk: (n: unknown) => void): void {
  for (const prop of node.properties || []) {
    if (!isAstNode(prop)) continue;
    if (prop.computed) {
      violations.push('Computed destructuring keys are not allowed');
    } else if (prop.key) {
      const k = prop.key.type === 'Identifier' ? prop.key.name : (typeof prop.key.value === 'string' ? prop.key.value : undefined);
      if (k && (FORBIDDEN_IDENTIFIERS.has(k) || FORBIDDEN_PROPERTIES.has(k))) {
        violations.push(`Destructuring property "${k}" is not allowed`);
      }
    }
    walk(prop.value);
    walk(prop.argument);
  }
}

/**
 * Scan TypeScript/JavaScript code via AST traversal.
 * Returns human-readable violation strings (empty when safe).
 */
export function scanCodeAst(code: string): string[] {
  const violations: string[] = [];
  let ast: unknown;

  try {
    const parser = tsPlugin.parsers.typescript as unknown as {
      parse: (text: string, opts: Record<string, unknown>) => unknown;
    };
    ast = parser.parse(code, { filepath: 'script.ts' });
  } catch {
    return ['Submitted code could not be parsed as valid TypeScript or JavaScript'];
  }

  const walkChildren = (node: AstNode, skipKeys: string[] = []): void => {
    for (const [k, v] of Object.entries(node)) {
      if (SKIP_CHILD_KEYS.has(k) || skipKeys.includes(k)) continue;
      if (Array.isArray(v)) {
        for (const item of v) walk(item);
      } else if (isAstNode(v)) {
        walk(v);
      }
    }
  };

  const walk = (raw: unknown): void => {
    if (!isAstNode(raw) || (raw.type && SKIP_TYPE_NODES.has(raw.type))) return;
    const node = raw;

    switch (node.type) {
      case 'ImportDeclaration': {
        const mod = node.source && typeof node.source.value === 'string' ? node.source.value : '';
        if (!ALLOWED_MODULE_RE.test(mod)) {
          violations.push('Only imports from "@playwright/..." are permitted');
        }
        for (const spec of node.specifiers || []) {
          if (spec.local?.name && FORBIDDEN_IDENTIFIERS.has(spec.local.name)) {
            violations.push(`Access to "${spec.local.name}" is not allowed`);
          }
          if (spec.imported?.name && FORBIDDEN_IDENTIFIERS.has(spec.imported.name)) {
            violations.push(`Import of "${spec.imported.name}" is not allowed`);
          }
        }
        return;
      }
      case 'ImportExpression':
        violations.push('Dynamic import() is not allowed');
        break;
      case 'MetaProperty':
        violations.push('Access to import.meta is not allowed');
        return;
      case 'WithStatement':
        violations.push('with statement is not allowed');
        break;
      case 'CallExpression':
      case 'OptionalCallExpression': {
        if (node.callee?.type === 'Identifier' && node.callee.name === 'require') {
          if (!isAllowedRequireCall(node)) {
            violations.push('Only static require("@playwright/...") is permitted');
          }
          for (const arg of node.arguments || []) walk(arg);
          return;
        }
        if (node.callee?.type === 'Identifier' && (node.callee.name === 'setTimeout' || node.callee.name === 'setInterval' || node.callee.name === 'setImmediate')) {
          const cb = node.arguments?.[0];
          const unwrapped = unwrapTsExpr(cb);
          if (!unwrapped || (unwrapped.type !== 'ArrowFunctionExpression' && unwrapped.type !== 'FunctionExpression')) {
            violations.push('Timer calls require a function expression callback');
          }
        }
        break;
      }
      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        walk(node.object);
        if (!node.computed) {
          const propName = node.property?.type === 'Identifier' ? node.property.name : undefined;
          if (propName && FORBIDDEN_PROPERTIES.has(propName)) {
            violations.push(`Access to ".${propName}" is not allowed`);
          }
          return;
        }
        const propNode = unwrapTsExpr(node.property);
        if (propNode?.type === 'Literal' && typeof propNode.value === 'number') {
          return;
        }
        if (propNode?.type === 'Literal' && typeof propNode.value === 'string') {
          if (FORBIDDEN_PROPERTIES.has(propNode.value) || FORBIDDEN_IDENTIFIERS.has(propNode.value)) {
            violations.push(`Bracket access to "${propNode.value}" is not allowed`);
          }
          checkStringSafety(propNode.value, violations);
          return;
        }
        violations.push('Dynamic computed property access is not allowed for security reasons');
        walk(node.property);
        return;
      }
      case 'ObjectPattern':
        checkObjectPattern(node, violations, walk);
        return;
      case 'Property': {
        if (node.computed) {
          violations.push('Computed object property keys are not allowed');
          walk(node.key);
        } else if (node.key) {
          const k = node.key.type === 'Identifier' ? node.key.name : (typeof node.key.value === 'string' ? node.key.value : undefined);
          if (k === '__proto__' || k === 'constructor') {
            violations.push(`Object property "${k}" is not allowed`);
          }
        }
        walk(node.value);
        return;
      }
      case 'MethodDefinition': {
        if (node.computed) {
          violations.push('Computed class method names are not allowed');
          walk(node.key);
        } else if (node.kind !== 'constructor' && node.key?.type === 'Identifier' && FORBIDDEN_PROPERTIES.has(node.key.name || '')) {
          violations.push(`Class method "${node.key.name}" is not allowed`);
        }
        walk(node.value);
        return;
      }
      case 'LabeledStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
        walkChildren(node, ['label']);
        return;
      case 'Identifier':
        if (node.name && FORBIDDEN_IDENTIFIERS.has(node.name)) {
          violations.push(`Access to "${node.name}" is not allowed`);
        }
        return;
      case 'Literal':
        if (typeof node.value === 'string') checkStringSafety(node.value, violations);
        return;
      case 'TemplateElement':
        checkStringSafety(String(node.cooked ?? node.raw ?? ''), violations);
        return;
      case 'BinaryExpression': {
        const folded = tryEvalConstString(node);
        if (folded !== null) checkStringSafety(folded, violations);
        break;
      }
    }

    walkChildren(node);
  };

  walk(ast);
  return [...new Set(violations)];
}
