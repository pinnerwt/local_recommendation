## 1. Logger Infrastructure

- [x] 1.1 Create `src/infra/logging/logger.ts` with `createLogger(component)` factory that returns a frozen `{ debug, info, warn, error }` object. Each method formats output as `[LEVEL HH:MM:SS.mmm component] message data` and maps to the corresponding console method. `debug`/`info`/`warn` check an in-memory `debugEnabled` flag and short-circuit when false. `error` always emits.
- [x] 1.2 Add `local:debugMode` storage item (`boolean`, fallback `false`) to `src/infra/storage/settings.ts`
- [x] 1.3 Add `session:debugLogs` storage item (array of `{ level, component, message, data?, timestamp }`, fallback `[]`) to `src/infra/storage/settings.ts`
- [x] 1.4 Add `getDebugMode()` and `setDebugMode()` functions to `src/infra/storage/state-store.ts`
- [x] 1.5 Wire logger module initialization: read `local:debugMode` at startup, register `storage.watch()` to keep in-memory flag synchronized
- [x] 1.6 Implement ring buffer persistence: append entries to `session:debugLogs`, cap at 500 entries. Error entries always persist. `debug`/`info`/`warn` persist only when debug mode is enabled.
- [x] 1.7 Write tests for `createLogger` in `src/infra/logging/logger.test.ts`: verify output format, debug mode gating, error always-on, ring buffer cap, storage watch sync

## 2. Content Script Instrumentation

- [ ] 2.1 Add `createLogger('content:bootstrap')` to `src/entrypoints/content/index.tsx` and log at each bootstrap stage: domain whitelist check, mute check, subscription fetch, toggle merge, feature activation start, bootstrap complete with active feature list
- [ ] 2.2 Add `createLogger('content:registry')` to `src/infra/ui/feature-registry.ts` and log per-feature decisions in `activateAll()`: skipped-by-toggle, skipped-by-shouldActivate, mounted. Log unmounts in `deactivateAll()`.
- [ ] 2.3 Update content script tests (`src/entrypoints/content/content.test.ts`) to account for logger presence

## 3. Background Service Worker Instrumentation

- [ ] 3.1 Add `createLogger('bg:alarms')` to `src/entrypoints/background/index.ts` and log: side panel behavior configured, alarm fired, startup license check, checkout URL detected
- [ ] 3.2 Replace 4 silent `catch {}` blocks in `src/entrypoints/background/index.ts` with `catch (e) { log.error(..., e) }`: `applyBreathingLightToTabs`, alarm handler, startup handler, tab updated handler
- [ ] 3.3 Add `createLogger('bg:handlers')` to `src/entrypoints/background/handlers.ts` and replace 8 silent `catch {}` blocks with error logging: `refreshLicenseFromBackend`, `getSubscriptionStatus`, `activateTrial`, `refreshLicense`, `getCheckoutUrl`, `getBillingPortalUrl`, `scoreCandidatesWithLlm`, `fetchPageContent`
- [ ] 3.4 Add `createLogger('bg:stream')` to stream handler in `src/entrypoints/background/handlers.ts` and log: stream request received (featureId), LLM config invalid, page context attached, port disconnect, stream handler error
- [ ] 3.5 Replace 1 silent `catch {}` block in `src/entrypoints/background/icon-toggle.ts` with error logging using `createLogger('bg:icons')`
- [ ] 3.6 Update background tests (`src/entrypoints/background/handlers.test.ts`, `background.test.ts`) to account for logger presence

## 4. Sidebar Instrumentation

- [ ] 4.1 Add `createLogger('sidebar:chat')` to `src/entrypoints/sidepanel/chat-controller.ts` and log: user message sent, stream started (message count), stream completed (response length), stream error, stream cancelled
- [ ] 4.2 Add `createLogger('sidebar:domain')` to domain state functions in `src/entrypoints/sidepanel/chat-controller.ts` and log: resolving domain state, domain resolved (with details), unsupported page, no active tab, domain resolution error, URL parse failure
- [ ] 4.3 Replace 2 silent `catch {}` blocks in `src/entrypoints/sidepanel/chat-controller.ts` with error logging
- [ ] 4.4 Update sidepanel tests (`src/entrypoints/sidepanel/sidepanel.test.ts`) to account for logger presence

## 5. Feature Module Catch Blocks

- [ ] 5.1 Replace 3 silent `catch {}` blocks in `src/features/predictive-preload/index.ts` with error logging using `createLogger('feature:predictive-preload')`
- [ ] 5.2 Replace 1 silent `catch {}` block in `src/features/predictive-preload/pre-summarizer.ts` with error logging
- [ ] 5.3 Replace 3 silent `catch {}` blocks in `src/features/auto-interactions/index.ts` with error logging using `createLogger('feature:auto-interactions')`
- [ ] 5.4 Replace 1 silent `catch {}` block in `src/features/auto-interactions/reply-generator.ts` with error logging
- [ ] 5.5 Replace 1 silent `catch {}` block in `src/features/auto-interactions/reply-detector.ts` with error logging
- [ ] 5.6 Replace 1 silent `catch {}` block in `src/features/web-summaries/index.ts` with error logging using `createLogger('feature:web-summaries')`
- [ ] 5.7 Replace 1 silent `catch {}` block in `src/features/web-summaries/summarizer.ts` with error logging
- [ ] 5.8 Replace 1 silent `catch {}` block in `src/features/web-summaries/query-detector.ts` with error logging
- [ ] 5.9 Replace 1 silent `catch {}` block in `src/features/content-filter/index.ts` with error logging using `createLogger('feature:content-filter')`
- [ ] 5.10 Replace 2 silent `catch {}` blocks in `src/features/discovery-feed/feed-loader.ts` with error logging using `createLogger('feature:discovery-feed')`
- [ ] 5.11 Replace 1 silent `catch {}` block in `src/features/browser-agent/task-executor.ts` with error logging using `createLogger('feature:browser-agent')`

## 6. Remaining Entrypoint Catch Blocks

- [ ] 6.1 Replace 1 silent `catch {}` block in `src/entrypoints/newtab/feed-mapping.ts` with error logging using `createLogger('content:newtab')`
- [ ] 6.2 Replace 1 silent `catch {}` block in `src/entrypoints/settings/section-config.ts` with error logging using `createLogger('settings:section')`
- [ ] 6.3 Replace 1 silent `catch {}` block in `src/entrypoints/settings/components/ExtractionPlanSection.ts` with error logging
- [ ] 6.4 Replace 1 silent `catch {}` block in `src/entrypoints/offscreen/main.ts` with error logging using `createLogger('infra:offscreen')`

## 7. Settings Page — Developer Section

- [ ] 7.1 Add `'developer'` to `SectionId` type and `SectionDepsMap` in `src/entrypoints/settings/section-config.ts` with deps providing `getDebugMode` and `setDebugMode`
- [ ] 7.2 Add `{ id: 'developer', title: 'Developer' }` as the last entry in `SECTION_DEFINITIONS`
- [ ] 7.3 Create Developer section renderer with a "Debug Mode" toggle and descriptive text explaining that it enables detailed logging to the browser console
- [ ] 7.4 Wire Developer section deps to `getDebugMode()`/`setDebugMode()` from state-store in the settings page App
- [ ] 7.5 Write tests for Developer section in `src/entrypoints/settings/options.test.ts` or co-located test: toggle renders, toggle updates storage

## 8. Verification

- [ ] 8.1 Run full test suite (`bun test`) and fix any failures introduced by logging changes
- [ ] 8.2 Run build (`bun run build` / WXT build) and verify no compilation errors
