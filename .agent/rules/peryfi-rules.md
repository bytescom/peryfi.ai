# peryfi.ai Workspace Rules

1. **Do not modify `IntroWelcomeCover.tsx`:** Onboarding Step 1 must remain intact.
2. **Respect Liquid Glass stacking & motion:**
   - Inside `<GlassSurface>`, wrap child content (icons, `TextInput`, labels) with `{ position: 'relative', zIndex: 1 }` so web `backdropFilter` layers never paint over them.
   - Never animate `opacity` on `<GlassSurface>` or any ancestor — animate `translateX`, `translateY`, or `scale` instead.
   - Use `<AmbientGlow />` with bleed margins (`-32px`) to avoid dual-shade seams on edges.
3. **Preserve Navigation & Header Conventions:**
   - Bottom tab bar is 3 tabs (`Home | Analytics | More`) plus the floating waveform AI button (`TabBar.tsx`, 80% cluster width, progressive bottom blur).
   - Analytics segments are `Transactions | Categories | Budget` (default: `Transactions`).
   - Top-level tab and detail screen titles stay centered with `fontSize: 24`.
4. **Enforce Agentic Safety Gate:**
   - Screen navigation via `agentEngine.ts` is safe and immediate.
   - Every money mutation (add/edit/delete transaction, goal, budget, loan, subscription) must propose confirmation and only execute after explicit user approval.
5. **Keep Platform & Security Boundaries Clean:**
   - Do not import `@prisma/client` in Expo `src/`.
   - Keep `SARVAM_API_KEY` and private credentials strictly in `backend/.env`.
   - Do not touch any outside/legacy Supabase project or sibling folder.
6. **Verify Before Finishing:**
   - Run `npm run typecheck`, targeted `npx eslint`, and relevant `npm test` suites after code edits.
   - On Windows PowerShell 5.1, avoid `&&`/`||` chaining.
