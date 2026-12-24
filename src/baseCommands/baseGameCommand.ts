import {Command, Flags} from '@oclif/core'

import {getProject, updateProject} from '@cli/api/index.js'
import {EditableProject, HandledError, Project} from '@cli/types'

import {BaseAuthenticatedCommand} from './baseAuthenticatedCommand.js'

export abstract class BaseGameCommand<T extends typeof Command> extends BaseAuthenticatedCommand<T> {
  static override flags = {
    ...BaseAuthenticatedCommand.flags,
    gameId: Flags.string({char: 'g', description: 'The ID of the game'}),
  }

  public async getGame(): Promise<Project> {
    try {
      const gameId = await this.getGameId()
      if (!gameId) this.errorNoGame()
      return await getProject(gameId)
    } catch (error: any) {
      if (error instanceof HandledError) {
        return this.error(error.message, {exit: 1})
      } else {
        throw error
      }
    }
  }

  public async updateGame(update: Partial<EditableProject>): Promise<Project> {
    const project = await this.getGame()
    const projectUpdate: EditableProject = {
      ...project,
      ...update,
    }
    const updatedProject = await updateProject(project.id, projectUpdate)
    // This folder's shipthis.json belongs to the game it names. Only update it when it
    // is this game; an empty folder has none, and another game's folder is not ours to edit.
    if (this.isLocalProject(updatedProject.id)) {
      await this.updateProjectConfig({project: updatedProject})
    }
    return updatedProject
  }
}
