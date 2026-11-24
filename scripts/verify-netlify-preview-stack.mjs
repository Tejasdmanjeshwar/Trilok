#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolvePreviewStack } from "./lib/netlify-preview-stack.mjs";
const [prPath, openPrsPath] = process.argv.slice(2);
if (!prPath || !openPrsPath) throw Error("Expected current PR JSON and open-PR listing");
const repository = process.env.GITHUB_REPOSITORY ?? "";
const expected = process.env.APPROVED_STACK_FINGERPRINT ?? "";
const pr = JSON.parse(readFileSync(prPath, "utf8"));
const actual = resolvePreviewStack(pr, JSON.parse(readFileSync(openPrsPath, "utf8")), repository);
if (!/^[a-f0-9]{64}$/.test(expected) || actual.fingerprint !== expected) throw Error("Preview PR stack changed after Verify; rerun CI before publishing");
console.log(JSON.stringify({status:"unchanged",chain:actual.chain.map(item=>item.number),fingerprint:actual.fingerprint}));
