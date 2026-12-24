import * as React from 'react'
import { DialogContent } from '../dialog'
import { RefNameTextBox } from '../lib/ref-name-text-box'
import { Ref } from '../lib/ref'
import { LinkButton } from '../lib/link-button'
import {
  Account,
  getAccountKey,
  getFriendlyEndpoint,
  isSameAccount,
} from '../../models/account'
import {
  CommitIdentityMode,
  getManagedCommitEmailError,
  getManagedCommitNameError,
  ICommitIdentityEdit,
  IManagedCommitIdentity,
} from '../../lib/managed-commit-identity'
import classNames from 'classnames'
import { Button } from '../lib/button'
import { TooltippedContent } from '../lib/tooltipped-content'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { InputError } from '../lib/input-description/input-error'
import { Caption } from '../lib/input-description/input-caption'
import { RadioGroup } from '../lib/radio-group'
import { TextBox } from '../lib/text-box'
import { GitConfigUserForm } from '../lib/git-config-user-form'
import { TabBar } from '../tab-bar'
import { Checkbox, CheckboxValue } from '../lib/checkbox'
import { Select } from '../lib/select'
import {
  shellFriendlyNames,
  SupportedHooksEnvShell,
} from '../../lib/hooks/config'

interface IGitProps {
  readonly commitIdentityMode: CommitIdentityMode
  readonly manageExternalApplications: boolean
  readonly onManageExternalApplicationsChanged: (enabled: boolean) => void
  readonly managedIdentities: ReadonlyArray<IManagedCommitIdentity>
  readonly onCommitIdentityModeChanged: (mode: CommitIdentityMode) => void
  readonly onManagedIdentityChanged: (edit: ICommitIdentityEdit) => void
  readonly name: string
  readonly email: string
  readonly defaultBranch: string
  readonly isLoadingGitConfig: boolean

  readonly accounts: ReadonlyArray<Account>

  readonly onNameChanged: (name: string) => void
  readonly onEmailChanged: (email: string) => void
  readonly onDefaultBranchChanged: (defaultBranch: string) => void

  readonly onEditGlobalGitConfig: () => void

  readonly selectedTabIndex?: number
  readonly onSelectedTabIndexChanged: (index: number) => void

  readonly onEnableGitHookEnvChanged: (enableGitHookEnv: boolean) => void
  readonly onCacheGitHookEnvChanged: (cacheGitHookEnv: boolean) => void
  readonly onSelectedShellChanged: (selectedShell: string) => void

  readonly enableGitHookEnv: boolean
  readonly cacheGitHookEnv: boolean
  readonly selectedShell: string
}

const windowsShells: ReadonlyArray<SupportedHooksEnvShell> = [
  'git-bash',
  'pwsh',
  'powershell',
  'cmd',
]

interface IGitState {
  /** The account key of the single identity row being edited, if any. */
  readonly expandedIdentityKey: string | null
  readonly isGitIdentityExpanded: boolean
}

export class Git extends React.Component<IGitProps, IGitState> {
  public constructor(props: IGitProps) {
    super(props)
    this.state = { expandedIdentityKey: null, isGitIdentityExpanded: false }
  }

  private get selectedTabIndex() {
    return this.props.selectedTabIndex ?? 0
  }

  private onTabClicked = (index: number) => {
    this.props.onSelectedTabIndexChanged?.(index)
  }

  private onEnableGitHookEnvChanged = (
    event: React.FormEvent<HTMLInputElement>
  ) => {
    this.props.onEnableGitHookEnvChanged(event.currentTarget.checked)
  }

  private onCacheGitHookEnvChanged = (
    event: React.FormEvent<HTMLInputElement>
  ) => {
    this.props.onCacheGitHookEnvChanged(event.currentTarget.checked)
  }

  private onSelectedShellChanged = (
    event: React.FormEvent<HTMLSelectElement>
  ) => {
    this.props.onSelectedShellChanged(event.currentTarget.value)
  }

  private renderHooksSettings() {
    return (
      <>
        <Checkbox
          label="从 Shell 加载挂钩环境变量"
          ariaDescribedBy="git-hooks-env-description"
          value={
            this.props.enableGitHookEnv ? CheckboxValue.On : CheckboxValue.Off
          }
          onChange={this.onEnableGitHookEnvChanged}
        />
        <p id="git-hooks-env-description" className="git-settings-description">
          执行挂钩时尝试加载 Shell 环境变量。如果您的挂钩依赖于通过 Shell
          配置文件设置的环境变量（如 nvm、rbenv、asdf 等）则需开启它。
        </p>

        {this.props.enableGitHookEnv && __WIN32__ && (
          <>
            <Select
              className="git-hook-shell-select"
              label={'加载环境变量用的 Shell'}
              value={this.props.selectedShell}
              onChange={this.onSelectedShellChanged}
            >
              {windowsShells
                .map(s => ({ key: s, title: shellFriendlyNames[s] }))
                .map(s => (
                  <option key={s.key} value={s.key}>
                    {s.title}
                  </option>
                ))}
            </Select>
          </>
        )}

        {this.props.enableGitHookEnv && (
          <>
            <Checkbox
              label="缓存环境变量"
              ariaDescribedBy="git-hooks-cache-description"
              onChange={this.onCacheGitHookEnvChanged}
              value={
                this.props.cacheGitHookEnv
                  ? CheckboxValue.On
                  : CheckboxValue.Off
              }
            />

            <div
              id="git-hooks-cache-description"
              className="settings-description"
            >
              开启缓存可以提升性能。但如果您的挂钩依赖于经常变动的环境变量，请关闭缓存。
            </div>
          </>
        )}
      </>
    )
  }

  public render() {
    return (
      <DialogContent className="git-preferences">
        <TabBar
          selectedIndex={this.selectedTabIndex}
          onTabClicked={this.onTabClicked}
        >
          <span>作者</span>
          <span>默认分支</span>
          <span>挂钩</span>
        </TabBar>
        <div className="git-preferences-content">{this.renderCurrentTab()}</div>
      </DialogContent>
    )
  }

  private renderCurrentTab() {
    if (this.selectedTabIndex === 0) {
      return this.renderGitConfigAuthorInfo()
    } else if (this.selectedTabIndex === 1) {
      return this.renderDefaultBranchSetting()
    } else if (this.selectedTabIndex === 2) {
      return this.renderHooksSettings()
    }

    return null
  }

  private renderGitConfigAuthorInfo() {
    return (
      <>
        <h2 id="commit-identity-management">提交姓名和邮箱</h2>
        <RadioGroup<CommitIdentityMode>
          ariaLabelledBy="commit-identity-management"
          className="commit-identity-mode"
          selectedKey={this.props.commitIdentityMode}
          radioButtonKeys={['git', 'desktop']}
          onSelectionChanged={this.props.onCommitIdentityModeChanged}
          renderRadioButtonLabelContents={this.renderIdentityModeLabel}
          renderRadioButtonDescription={this.renderIdentityModeDescription}
        />
        {this.props.commitIdentityMode === 'desktop'
          ? this.renderManagedIdentities()
          : this.renderGitIdentity()}
      </>
    )
  }

  private renderIdentityModeLabel = (mode: CommitIdentityMode) =>
    mode === 'git' ? '使用 Git 配置' : '为每个账号使用独立的提交身份'

  private renderIdentityModeDescription = (mode: CommitIdentityMode) =>
    mode === 'git'
      ? '提交使用您的 Git 姓名和邮箱（包括仓库级设置）。此处的更改会更新您的全局 Git 配置，其他应用也会使用该配置。'
      : '提交使用为该仓库分配的账号所配置的身份。未分配的仓库将继续使用 Git 配置。'

  private onManageExternalApplicationsChanged = (
    event: React.FormEvent<HTMLInputElement>
  ) => {
    this.props.onManageExternalApplicationsChanged(event.currentTarget.checked)
  }

  private renderManagedIdentities() {
    return (
      <>
        <Checkbox
          label="为外部应用管理提交作者身份"
          value={
            this.props.manageExternalApplications
              ? CheckboxValue.On
              : CheckboxValue.Off
          }
          onChange={this.onManageExternalApplicationsChanged}
          ariaDescribedBy="external-authorship-description"
        />
        <p
          id="external-authorship-description"
          className="settings-description"
        >
          将这些身份用作 GitHub Desktop 跟踪的仓库（包括链接工作树）的 Git
          默认值。仓库级 Git 设置仍优先。关闭时，仅 GitHub Desktop
          使用这些身份。
        </p>
        {this.props.managedIdentities.length === 0 ? (
          <p>请登录账号以配置其提交身份。</p>
        ) : (
          <ul
            className="managed-identity-list"
            aria-labelledby="commit-identity-management"
          >
            {this.props.managedIdentities.map((identity, index) => {
              const key = getAccountKey(identity)
              return (
                <ManagedIdentityRow
                  key={key}
                  id={`managed-identity-${index}`}
                  identity={identity}
                  signedOut={
                    !this.props.accounts.some(a => isSameAccount(a, identity))
                  }
                  expanded={this.state.expandedIdentityKey === key}
                  onToggleExpanded={this.onToggleIdentityExpanded}
                  onChanged={this.props.onManagedIdentityChanged}
                />
              )
            })}
          </ul>
        )}
      </>
    )
  }

  private onToggleIdentityExpanded = (identity: IManagedCommitIdentity) => {
    const key = getAccountKey(identity)
    this.setState(state => ({
      expandedIdentityKey: state.expandedIdentityKey === key ? null : key,
    }))
  }

  private renderGitIdentity() {
    const expanded = this.state.isGitIdentityExpanded
    return (
      <div className="managed-identity-list">
        <div className={classNames('managed-identity', { expanded })}>
          <div className="managed-identity-summary">
            <div className="managed-identity-details">
              {this.props.isLoadingGitConfig ? (
                <div className="managed-identity-primary">
                  正在加载 Git 配置…
                </div>
              ) : (
                <IdentityNameAndEmail
                  name={this.props.name}
                  email={this.props.email}
                />
              )}
              <div
                className="managed-identity-account"
                id="git-identity-description"
              >
                全局 Git 配置
              </div>
            </div>
            <Button
              size="small"
              onClick={this.onToggleGitIdentityExpanded}
              disabled={this.props.isLoadingGitConfig}
              ariaExpanded={expanded}
              ariaControls={expanded ? 'git-identity-editor' : undefined}
              ariaLabel={
                expanded ? '完成编辑全局 Git 身份' : '编辑全局 Git 身份'
              }
            >
              {expanded ? '完成' : '编辑'}
            </Button>
          </div>
          {expanded && (
            <div
              id="git-identity-editor"
              className="managed-identity-editor"
              role="group"
              aria-labelledby="git-identity-description"
            >
              <GitConfigUserForm
                email={this.props.email}
                name={this.props.name}
                isLoadingGitConfig={this.props.isLoadingGitConfig}
                accounts={this.props.accounts}
                onEmailChanged={this.props.onEmailChanged}
                onNameChanged={this.props.onNameChanged}
              />
              {this.renderEditGlobalGitConfigInfo()}
            </div>
          )}
        </div>
      </div>
    )
  }

  private onToggleGitIdentityExpanded = () => {
    this.setState(state => ({
      isGitIdentityExpanded: !state.isGitIdentityExpanded,
    }))
  }

  private renderDefaultBranchSetting() {
    return (
      <div className="default-branch-component">
        <h2 id="default-branch-heading">新建仓库默认分支名</h2>

        <RefNameTextBox
          initialValue={this.props.defaultBranch}
          onValueChange={this.props.onDefaultBranchChanged}
          ariaLabelledBy={'default-branch-heading'}
          ariaDescribedBy="default-branch-description"
          warningMessageVerb="记录"
        />

        <p id="default-branch-description" className="git-settings-description">
          GitHub 的默认分支名是 <Ref>main</Ref>
          。如果您的开发规范有特殊要求，或某些工具仍依赖旧的默认分支名{' '}
          <Ref>master</Ref>，可以在此设定所需名称。
        </p>

        {this.renderEditGlobalGitConfigInfo()}
      </div>
    )
  }

  private renderEditGlobalGitConfigInfo() {
    return (
      <p className="git-settings-description">
        以上设置将会{' '}
        <LinkButton onClick={this.props.onEditGlobalGitConfig}>
          修改您的全局 Git 配置文件
        </LinkButton>
        。
      </p>
    )
  }
}

interface IManagedIdentityRowProps {
  readonly id: string
  readonly identity: IManagedCommitIdentity
  readonly signedOut: boolean
  readonly expanded: boolean
  readonly onToggleExpanded: (identity: IManagedCommitIdentity) => void
  readonly onChanged: (edit: ICommitIdentityEdit) => void
}

function ManagedIdentityRow({
  id,
  identity,
  signedOut,
  expanded,
  onToggleExpanded,
  onChanged,
}: IManagedIdentityRowProps) {
  const { endpoint, login, name, email } = identity
  const host = getFriendlyEndpoint(endpoint)
  const nameError = getManagedCommitNameError(name)
  const emailError = getManagedCommitEmailError(email)
  const invalid = nameError !== undefined || emailError !== undefined
  const editorId = `${id}-editor`
  const accountId = `${id}-account`

  const onNameChanged = React.useCallback(
    (name: string) => onChanged({ endpoint, login, name }),
    [endpoint, login, onChanged]
  )
  const onEmailChanged = React.useCallback(
    (email: string) => onChanged({ endpoint, login, email }),
    [endpoint, login, onChanged]
  )
  const onToggle = React.useCallback(
    () => onToggleExpanded(identity),
    [identity, onToggleExpanded]
  )

  return (
    <li
      className={classNames('managed-identity', {
        expanded,
        invalid: invalid && !expanded,
      })}
    >
      <div className="managed-identity-summary">
        <div className="managed-identity-details">
          <IdentityNameAndEmail name={name} email={email} />
          <div className="managed-identity-account" id={accountId}>
            <span className="managed-identity-login">@{login}</span>
            <span className="managed-identity-host">{host}</span>
            {signedOut && (
              <span className="managed-identity-signed-out">已退出</span>
            )}
          </div>
          {invalid && !expanded && (
            <div className="managed-identity-attention">
              <Octicon symbol={octicons.stop} />
              需要有效的姓名和邮箱
            </div>
          )}
        </div>
        <Button
          size="small"
          onClick={onToggle}
          ariaExpanded={expanded}
          ariaControls={expanded ? editorId : undefined}
          ariaLabel={`${expanded ? '完成编辑' : '编辑'} ${host} 上的 @${login}`}
        >
          {expanded ? '完成' : '编辑'}
        </Button>
      </div>
      {expanded && (
        <div
          id={editorId}
          className="managed-identity-editor"
          role="group"
          aria-labelledby={accountId}
        >
          <ManagedIdentityField
            id={`${id}-name`}
            label="姓名"
            value={name}
            overridden={identity.nameOverridden}
            error={nameError}
            autoFocus={true}
            onValueChanged={onNameChanged}
          />
          <ManagedIdentityField
            id={`${id}-email`}
            label="邮箱"
            value={email}
            overridden={identity.emailOverridden}
            error={emailError}
            autoFocus={false}
            onValueChanged={onEmailChanged}
          />
        </div>
      )}
    </li>
  )
}

function IdentityNameAndEmail({
  name,
  email,
}: Pick<IManagedCommitIdentity, 'name' | 'email'>) {
  return (
    <div className="managed-identity-primary">
      <TooltippedContent
        tagName="span"
        className={classNames('managed-identity-name', {
          missing: name.trim().length === 0,
        })}
        tooltip={name}
        onlyWhenOverflowed={true}
      >
        {name.trim().length > 0 ? name : '无姓名'}
      </TooltippedContent>
      <TooltippedContent
        tagName="span"
        className={classNames('managed-identity-email', {
          missing: email.trim().length === 0,
        })}
        tooltip={email}
        onlyWhenOverflowed={true}
      >
        {email.trim().length > 0 ? email : '无邮箱'}
      </TooltippedContent>
    </div>
  )
}

interface IManagedIdentityFieldProps {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly overridden: boolean
  readonly error: string | undefined
  readonly autoFocus: boolean
  readonly onValueChanged: (value: string) => void
}

function ManagedIdentityField({
  id,
  label,
  value,
  overridden,
  error,
  autoFocus,
  onValueChanged,
}: IManagedIdentityFieldProps) {
  const descriptionId = `${id}-description`
  return (
    <div className="managed-identity-field">
      <TextBox
        label={label}
        value={value}
        required={true}
        autoFocus={autoFocus}
        ariaDescribedBy={descriptionId}
        onValueChanged={onValueChanged}
      />
      {error !== undefined ? (
        <InputError
          id={descriptionId}
          trackedUserInput={value}
          ariaLiveMessage={error}
        >
          {error}
        </InputError>
      ) : (
        <Caption id={descriptionId}>
          {overridden ? '自定义' : '来自您的个人资料'}
        </Caption>
      )}
    </div>
  )
}
