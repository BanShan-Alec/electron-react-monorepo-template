import { IPC_CHANNELS } from '@app/shared/constants/ipc-channels';
import {
  openDirectoryInputSchema,
  openFileInputSchema,
  saveFileInputSchema,
} from '@app/shared/schemas/dialog';
import { openExternalInputSchema, showItemInFolderInputSchema } from '@app/shared/schemas/shell';
import { dialogService } from '../services/dialog.service';
import { handleTraced } from '../telemetry/ipc-tracer';

export function registerDialogControllers(): void {
  handleTraced(IPC_CHANNELS.DIALOG_OPEN_FILE, { schema: openFileInputSchema }, (data) =>
    dialogService.openFile(data),
  );

  handleTraced(IPC_CHANNELS.DIALOG_OPEN_DIRECTORY, { schema: openDirectoryInputSchema }, (data) =>
    dialogService.openDirectory(data),
  );

  handleTraced(IPC_CHANNELS.DIALOG_SAVE_FILE, { schema: saveFileInputSchema }, (data) =>
    dialogService.saveFile(data),
  );

  handleTraced(
    IPC_CHANNELS.SHELL_SHOW_ITEM_IN_FOLDER,
    { schema: showItemInFolderInputSchema },
    async (data) => {
      await dialogService.showItemInFolder(data.path);
      return { success: true };
    },
  );

  handleTraced(
    IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
    { schema: openExternalInputSchema },
    async (url) => {
      await dialogService.openExternal(url);
      return { success: true };
    },
  );
}
