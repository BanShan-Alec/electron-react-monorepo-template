import type { z } from 'zod';
import type {
  changelogSchema,
  changelogSectionSchema,
  releaseInfoSchema,
  updaterCheckInputSchema,
  updaterCheckSourceSchema,
  updaterMockActionSchema,
  updaterProgressSchema,
  updaterSnapshotSchema,
  updaterStateSchema,
} from '../schemas/updater';

export type UpdaterState = z.infer<typeof updaterStateSchema>;
export type UpdaterCheckSource = z.infer<typeof updaterCheckSourceSchema>;
export type UpdaterCheckInput = z.infer<typeof updaterCheckInputSchema>;
export type UpdaterProgress = z.infer<typeof updaterProgressSchema>;
export type ReleaseInfo = z.infer<typeof releaseInfoSchema>;
export type ChangelogSection = z.infer<typeof changelogSectionSchema>;
export type Changelog = z.infer<typeof changelogSchema>;
export type UpdaterSnapshot = z.infer<typeof updaterSnapshotSchema>;
export type UpdaterMockAction = z.infer<typeof updaterMockActionSchema>;
