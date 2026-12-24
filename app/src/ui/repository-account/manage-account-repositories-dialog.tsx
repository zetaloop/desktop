import * as React from 'react'
import memoizeOne from 'memoize-one'
import {
  getAccountRepositoryChanges,
  getInitialAccountRepositorySelection,
  getRepositoriesForAccountHost,
} from '../../lib/account-repositories'
import { Account, isSameAccount } from '../../models/account'
import {
  Repository,
  RepositoryWithGitHubRepository,
  getRepositoryAccountIdentity,
} from '../../models/repository'
import {
  DefaultDialogFooter,
  Dialog,
  DialogContent,
  DialogError,
  DialogFooter,
} from '../dialog'
import { OkCancelButtonGroup } from '../dialog/ok-cancel-button-group'
import { Dispatcher } from '../dispatcher'
import { Button } from '../lib/button'
import { Checkbox, CheckboxValue } from '../lib/checkbox'
import { TextBox } from '../lib/text-box'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'

interface IManageAccountRepositoriesDialogProps {
  readonly account: Account
  readonly accounts: ReadonlyArray<Account>
  readonly repositories: ReadonlyArray<Repository>
  readonly dispatcher: Dispatcher
  readonly onDismissed: () => void
}

interface IManageAccountRepositoriesDialogState {
  readonly selected: ReadonlySet<number>
  /**
   * The repositories the selection has been initialized for, so that
   * repositories added while the dialog is open get the default selection
   * without resetting the user's choices for existing ones.
   */
  readonly knownRepositoryIds: ReadonlySet<number>
  /** The repositories that knownRepositoryIds was computed from. */
  readonly knownRepositories: ReadonlyArray<Repository> | null
  readonly filterText: string
  readonly isSubmitting: boolean
  readonly error: string | null
}

/**
 * Describe a repository's current account assignment relative to the account
 * being managed.
 */
export function describeRepositoryAccount(
  repository: Repository,
  account: Account,
  accounts: ReadonlyArray<Account>
): string {
  const identity = getRepositoryAccountIdentity(repository)
  if (identity === null) {
    return '未分配'
  }
  if (isSameAccount(account, identity)) {
    return `@${identity.login}（当前账号）`
  }
  return accounts.some(a => isSameAccount(a, identity))
    ? `@${identity.login}`
    : `@${identity.login}（已退出）`
}

function matchesFilter(
  repository: RepositoryWithGitHubRepository,
  filter: string
) {
  return [
    repository.name,
    repository.gitHubRepository.fullName,
    repository.alias ?? '',
    repository.path,
  ].some(value => value.toLowerCase().includes(filter))
}

/** How a repository is currently assigned relative to the managed account. */
type RepositoryAssignment = 'unassigned' | 'this-account' | 'other-account'

function getRepositoryAssignment(
  repository: Repository,
  account: Account
): RepositoryAssignment {
  const identity = getRepositoryAccountIdentity(repository)
  if (identity === null) {
    return 'unassigned'
  }
  return isSameAccount(account, identity) ? 'this-account' : 'other-account'
}

interface IAccountRepositoryRowProps {
  readonly repository: RepositoryWithGitHubRepository
  readonly association: string
  readonly assignment: RepositoryAssignment
  readonly selected: boolean
  readonly onChange: (
    repository: RepositoryWithGitHubRepository,
    selected: boolean
  ) => void
}

class AccountRepositoryRow extends React.Component<IAccountRepositoryRowProps> {
  private onChange = (event: React.FormEvent<HTMLInputElement>) => {
    this.props.onChange(this.props.repository, event.currentTarget.checked)
  }

  public render() {
    const { repository, association, assignment, selected } = this.props
    const descriptionId = `manage-account-repository-${repository.id}`
    return (
      <li className="account-repository">
        <Checkbox
          value={selected ? CheckboxValue.On : CheckboxValue.Off}
          onChange={this.onChange}
          ariaDescribedBy={descriptionId}
          label={repository.alias ?? repository.name}
        />
        <div id={descriptionId} className="account-repository-details">
          <span className="account-repository-full-name">
            {repository.gitHubRepository.fullName}
          </span>
          <span className={`account-repository-association ${assignment}`}>
            {assignment !== 'unassigned' && (
              <Octicon symbol={octicons.person} />
            )}
            {association}
          </span>
        </div>
      </li>
    )
  }
}

/** Assigns the account to the selected repositories on its host. */
export class ManageAccountRepositoriesDialog extends React.Component<
  IManageAccountRepositoriesDialogProps,
  IManageAccountRepositoriesDialogState
> {
  public static getDerivedStateFromProps(
    props: IManageAccountRepositoriesDialogProps,
    state: IManageAccountRepositoriesDialogState
  ): Partial<IManageAccountRepositoriesDialogState> | null {
    if (props.repositories === state.knownRepositories) {
      return null
    }

    const hostRepositories = getRepositoriesForAccountHost(
      props.repositories,
      props.account
    )
    const added = hostRepositories.filter(
      r => !state.knownRepositoryIds.has(r.id)
    )
    const ids = new Set(hostRepositories.map(r => r.id))
    const selected = new Set([...state.selected].filter(id => ids.has(id)))
    for (const id of getInitialAccountRepositorySelection(
      added,
      props.account
    )) {
      selected.add(id)
    }

    return {
      selected,
      knownRepositoryIds: ids,
      knownRepositories: props.repositories,
    }
  }

  private getHostRepositories = memoizeOne(
    (repositories: ReadonlyArray<Repository>, account: Account) =>
      getRepositoriesForAccountHost(repositories, account)
  )

  private getFilteredRepositories = memoizeOne(
    (
      repositories: ReadonlyArray<RepositoryWithGitHubRepository>,
      filterText: string
    ) => {
      const filter = filterText.trim().toLowerCase()
      return filter.length === 0
        ? repositories
        : repositories.filter(r => matchesFilter(r, filter))
    }
  )

  public constructor(props: IManageAccountRepositoriesDialogProps) {
    super(props)
    this.state = {
      selected: new Set(),
      knownRepositoryIds: new Set(),
      knownRepositories: null,
      filterText: '',
      isSubmitting: false,
      error: null,
    }
  }

  private get hostRepositories() {
    return this.getHostRepositories(this.props.repositories, this.props.account)
  }

  private get filteredRepositories() {
    return this.getFilteredRepositories(
      this.hostRepositories,
      this.state.filterText
    )
  }

  private get hasChanges() {
    return (
      getAccountRepositoryChanges(
        this.hostRepositories,
        this.props.account,
        this.state.selected
      ).length > 0
    )
  }

  private onFilterTextChanged = (filterText: string) => {
    this.setState({ filterText })
  }

  private setSelected(ids: ReadonlyArray<number>, selected: boolean) {
    this.setState(state => {
      const next = new Set(state.selected)
      for (const id of ids) {
        if (selected) {
          next.add(id)
        } else {
          next.delete(id)
        }
      }
      return { selected: next }
    })
  }

  private onSelectAll = () => {
    this.setSelected(
      this.filteredRepositories.map(r => r.id),
      true
    )
  }

  private onSelectNone = () => {
    this.setSelected(
      this.filteredRepositories.map(r => r.id),
      false
    )
  }

  private onSubmit = async () => {
    const { account, dispatcher } = this.props
    const shown = new Set(this.hostRepositories.map(r => r.id))
    this.setState({ isSubmitting: true, error: null })
    try {
      await dispatcher.updateAccountRepositories(
        account,
        shown,
        this.state.selected
      )
    } catch (e) {
      this.setState({
        isSubmitting: false,
        error: e instanceof Error ? e.message : String(e),
      })
      return
    }
    this.props.onDismissed()
  }

  private onRepositoryChanged = (
    repository: RepositoryWithGitHubRepository,
    selected: boolean
  ) => {
    this.setSelected([repository.id], selected)
  }

  private renderRepository = (repository: RepositoryWithGitHubRepository) => (
    <AccountRepositoryRow
      key={repository.id}
      repository={repository}
      association={describeRepositoryAccount(
        repository,
        this.props.account,
        this.props.accounts
      )}
      assignment={getRepositoryAssignment(repository, this.props.account)}
      selected={this.state.selected.has(repository.id)}
      onChange={this.onRepositoryChanged}
    />
  )

  private renderEmpty() {
    return (
      <p>
        {this.props.account.friendlyEndpoint} 上没有可分配给 @
        {this.props.account.login} 的仓库。
      </p>
    )
  }

  private renderRepositories() {
    const { account } = this.props
    const repositories = this.filteredRepositories
    const total = this.hostRepositories.length
    const selectedCount = this.hostRepositories.filter(r =>
      this.state.selected.has(r.id)
    ).length
    return (
      <>
        <p>
          选择要在 {account.friendlyEndpoint} 上使用 @{account.login} 进行
          GitHub API 请求和 HTTPS 认证的仓库。这不会更改您的 Git
          远程仓库地址。如果您已在 Git
          设置中为每个账号配置了独立的提交姓名和邮箱，这也会决定这些仓库中提交所使用的姓名和邮箱。
        </p>
        <TextBox
          className="account-repositories-filter"
          type="search"
          placeholder="筛选仓库"
          ariaLabel="筛选仓库"
          prefixedIcon={octicons.search}
          value={this.state.filterText}
          onValueChanged={this.onFilterTextChanged}
          displayClearButton={true}
        />
        <div className="account-repositories-box">
          <div className="account-repositories-header">
            <span className="account-repositories-count">
              已选择 {selectedCount} / {total} 个
            </span>
            <Button size="small" onClick={this.onSelectAll}>
              全选
            </Button>
            <Button size="small" onClick={this.onSelectNone}>
              全不选
            </Button>
          </div>
          {repositories.length === 0 ? (
            <p className="account-repositories-no-matches">
              没有符合筛选条件的仓库。
            </p>
          ) : (
            <ul
              className="account-repositories-list"
              aria-label={`${account.friendlyEndpoint} 上的仓库`}
            >
              {repositories.map(this.renderRepository)}
            </ul>
          )}
        </div>
        <p className="account-repositories-note">
          取消勾选已分配给 @{account.login}{' '}
          的仓库会使其变为未分配；其他未勾选的仓库会保留其当前账号。
        </p>
      </>
    )
  }

  public render() {
    const isEmpty = this.hostRepositories.length === 0
    const { isSubmitting, error } = this.state
    return (
      <Dialog
        id="manage-account-repositories"
        title={`管理 @${this.props.account.login} 的仓库`}
        onDismissed={this.props.onDismissed}
        onSubmit={isEmpty ? this.props.onDismissed : this.onSubmit}
        loading={isSubmitting}
        disabled={isSubmitting}
      >
        {error !== null && <DialogError>{error}</DialogError>}
        <DialogContent>
          {isEmpty ? this.renderEmpty() : this.renderRepositories()}
        </DialogContent>
        {isEmpty ? (
          <DefaultDialogFooter />
        ) : (
          <DialogFooter>
            <OkCancelButtonGroup
              okButtonText="分配所选"
              okButtonDisabled={!this.hasChanges}
            />
          </DialogFooter>
        )}
      </Dialog>
    )
  }
}
