import { shell } from '../../lib/app-shell'
import { Dispatcher } from '../dispatcher'
import { getDefaultFileAction } from './default-file-action'

/**
 * Opens a repository file with its default program, or reveals it when default
 * opening is restricted.
 */
export async function openFile(
  fullPath: string,
  dispatcher: Dispatcher
): Promise<void> {
  if (getDefaultFileAction(fullPath) === 'reveal') {
    await shell.showItemInFolder(fullPath)
    return
  }

  const errorMessage = await shell.openPath(fullPath)

  if (errorMessage !== '') {
    const error = {
      name: 'no-external-program',
      message: `无法用外部软件打开 ${fullPath} 文件。请检查该文件扩展名是否存在默认处理软件。`,
    }
    await dispatcher.postError(error)
  }
}
