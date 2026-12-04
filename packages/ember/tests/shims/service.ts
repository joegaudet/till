// A small stand-in for @ember/service in the unit tests.
export default class Service {
  constructor(public owner?: unknown) {}
  willDestroy(): void {}
}
