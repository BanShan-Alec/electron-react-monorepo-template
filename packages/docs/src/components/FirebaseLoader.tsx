'use client';

import { useEffect } from 'react';

export function FirebaseLoader() {
  useEffect(() => {
    void import('../lib/firebase')
      .then(({ initFirebaseTelemetry }) => initFirebaseTelemetry())
      .catch((error) => {
        console.error('[firebase] telemetry init failed', error);
      });
  }, []);

  return null;
}
