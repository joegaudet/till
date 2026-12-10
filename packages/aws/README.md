# @till-ts/aws

The AWS stores for Till: Secrets Manager (`aws-sm://`) and SSM Parameter Store (`aws-ssm://`). It batches the reads and never writes.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/aws
```

## Use

```ts
import { awsSecretsManager, awsSsm } from '@till-ts/aws'

const providers = { 'aws-sm': awsSecretsManager(), 'aws-ssm': awsSsm() }
```

The guide: <https://ember-workbench.dev/till/guide/stores.html>

## License

MIT
