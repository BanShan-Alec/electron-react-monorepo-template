import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { updateConfigInputSchema } from '@app/shared/schemas/config';
import { broadcast } from '../modules/window/window-registry';
import { configService } from '../services/config.service';
import { handleTraced } from '../telemetry/ipc-tracer';

export function registerConfigControllers(): void {
  handleTraced(IPC_CHANNELS.CONFIG_GET, () => configService.getConfig());

  handleTraced(IPC_CHANNELS.CONFIG_UPDATE, { schema: updateConfigInputSchema }, (data) => {
    const updated = configService.updateConfig(data);
    broadcast(IPC_CHANNELS.CONFIG_EVENT_CHANGED, updated);
    return updated;
  });

  handleTraced(IPC_CHANNELS.CONFIG_RESET, () => {
    const reset = configService.resetConfig();
    broadcast(IPC_CHANNELS.CONFIG_EVENT_CHANGED, reset);
    return reset;
  });
}
