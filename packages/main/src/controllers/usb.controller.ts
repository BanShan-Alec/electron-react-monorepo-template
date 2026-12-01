import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import { usbService } from '../services/usb.service';
import { handleTraced } from '../telemetry/ipc-tracer';

export function registerUsbControllers(): void {
  handleTraced(IPC_CHANNELS.USB_GET_DEVICE_LIST, () => usbService.getDeviceList());
}
