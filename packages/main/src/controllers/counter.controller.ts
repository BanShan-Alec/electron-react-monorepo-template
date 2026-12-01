import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { stepInputSchema } from '@app/shared/schemas/counter';
import { counterService } from '../services/counter.service';
import { handleTraced } from '../telemetry/ipc-tracer';

export function registerCounterControllers(): void {
  handleTraced(IPC_CHANNELS.COUNTER_GET, () => counterService.getCounter());

  handleTraced(IPC_CHANNELS.COUNTER_INCREMENT, { schema: stepInputSchema }, (data) =>
    counterService.increment(data.step),
  );

  handleTraced(IPC_CHANNELS.COUNTER_DECREMENT, { schema: stepInputSchema }, (data) =>
    counterService.decrement(data.step),
  );

  handleTraced(IPC_CHANNELS.COUNTER_RESET, () => counterService.reset());
}
