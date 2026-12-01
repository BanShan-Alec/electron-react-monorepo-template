import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { calculateInputSchema } from '@app/shared/schemas/calculator';
import { calculatorService } from '../services/calculator.service';
import { handleTraced } from '../telemetry/ipc-tracer';

export function registerCalculatorControllers(): void {
  handleTraced(IPC_CHANNELS.CALCULATOR_CALCULATE, { schema: calculateInputSchema }, (data) =>
    calculatorService.calculate(data),
  );
}
