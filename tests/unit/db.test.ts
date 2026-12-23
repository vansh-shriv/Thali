import { expect, it } from 'vitest';
import { strictTls } from '@/server/db';

it('asks for a checked certificate by name, and leaves every other choice alone', () => {
  expect(strictTls('postgres://h/db?sslmode=require&channel_binding=require')).toBe(
    'postgres://h/db?sslmode=verify-full&channel_binding=require',
  );
  for (const url of [
    'postgres://h/db',
    'postgres://h/db?sslmode=disable',
    'postgres://h/db?sslmode=verify-full',
    'postgres://h/db?uselibpqcompat=true&sslmode=require',
  ])
    expect(strictTls(url)).toBe(url);
});
