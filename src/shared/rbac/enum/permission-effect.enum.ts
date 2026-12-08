// What an individual permission record does for one person:
// GRANT adds a permission on top of their roles; REMOVE takes away one their roles give.
export enum PermissionEffect {
  GRANT = 'GRANT',
  REMOVE = 'REMOVE',
}
