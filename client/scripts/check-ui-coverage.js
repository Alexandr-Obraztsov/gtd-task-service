#!/usr/bin/env node
// Проверка покрытия интерфейса тестами (C5): каждый строковый data-testid из
// client/src/**/*.{jsx,js} должен встречаться строкой хотя бы в одном тестовом файле.
// Без аргументов — код выхода 1, если есть непокрытые; с --report — всегда 0.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(clientRoot, 'src');
const reportOnly = process.argv.includes('--report');

const TEST_FILE = /\.test\.(js|jsx)$/;
const SKIP_FILES = new Set([path.join(srcDir, 'setupTests.js')]);

// Строковые data-testid: data-testid="…", data-testid='…', data-testid={'…'}.
const TESTID_PATTERNS = [
  /data-testid="([^"]+)"/g,
  /data-testid='([^']+)'/g,
  /data-testid=\{\s*'([^']+)'\s*\}/g,
  /data-testid=\{\s*"([^"]+)"\s*\}/g,
];

function listSourceFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listSourceFiles(full));
    } else if (/\.(jsx|js)$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

const files = listSourceFiles(srcDir);
const sourceFiles = files.filter((file) => !TEST_FILE.test(file) && !SKIP_FILES.has(file));
const testFiles = files.filter((file) => TEST_FILE.test(file));
const testsTextSplit = testFiles.map((file) => readFileSync(file, 'utf8'));

const testIds = new Map(); // id -> файл первого объявления (для сообщений)
const duplicates = [];
for (const file of sourceFiles) {
  const source = readFileSync(file, 'utf8');
  for (const pattern of TESTID_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      const id = match[1];
      if (testIds.has(id)) {
        if (testIds.get(id) !== file) duplicates.push(id);
      } else {
        testIds.set(id, path.relative(clientRoot, file));
      }
    }
  }
}

function coveredBy(id) {
  const quoted = [`"${id}"`, `'${id}'`, '`' + id + '`'];
  return testFiles.filter((file, index) => quoted.some((form) => testsTextSplit[index].includes(form)));
}

const uncovered = [...testIds.keys()].filter((id) => coveredBy(id).length === 0);

if (reportOnly) {
  console.log(`Компонентных файлов: ${sourceFiles.length}, тестовых: ${testFiles.length}`);
  console.log(`data-testid всего: ${testIds.size}, покрыто тестами: ${testIds.size - uncovered.length}`);
  if (uncovered.length > 0) {
    console.log('\nНепокрытые data-testid:');
    for (const id of uncovered) console.log(`  ${id}  (${testIds.get(id)})`);
  }
  if (duplicates.length > 0) {
    console.log(`\nПовторы data-testid (одно значение в нескольких файлах): ${[...new Set(duplicates)].join(', ')}`);
  }
  process.exit(0);
}

if (uncovered.length > 0) {
  console.error(`Непокрытые data-testid (${uncovered.length} из ${testIds.size}):`);
  for (const id of uncovered) console.error(`  ${id}  (${testIds.get(id)})`);
  console.error('Добавьте тест, использующий каждый перечисленный data-testid.');
  process.exit(1);
}

console.log(`UI-покрытие: все ${testIds.size} data-testid из client/src встречаются в тестах (тестовых файлов: ${testFiles.length}).`);
