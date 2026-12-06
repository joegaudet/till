// The parts of the Ember API that the addon uses. The app gives the real modules (ember-source);
// these declarations let the addon compile with no Ember install.
declare module '@ember/service' {
  export default class Service {
    constructor(owner?: unknown)
    willDestroy(): void
  }
}
declare module '@glimmer/tracking' {
  export function tracked(
    target: object,
    key: string,
    descriptor: PropertyDescriptor & { initializer?: () => unknown },
  ): PropertyDescriptor
}
declare module '@ember/destroyable' {
  export function registerDestructor<T extends object>(
    destroyable: T,
    destructor: (destroyable: T) => void,
  ): void
}
