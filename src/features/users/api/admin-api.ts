import { endpoints } from '../../../services/api/endpoints'
import { httpDelete, httpGet, httpGetBlob, httpPatch, httpPost, httpPut } from '../../../services/http/http-client'
export interface Page<T>{items:T[];page:number;pageSize:number;totalCount:number}
export interface UserAccount{id:number;departmentId:number|null;majorId:number|null;email:string;fullName:string;phone:string|null;studentCode:string|null;employeeCode:string|null;title:string|null;status:'ACTIVE'|'INACTIVE'|'SUSPENDED';accessFailedCount:number;lockoutEndAt:string|null;lastLoginAt?:string|null;roles:string[];concurrencyToken?:string|null;classCode?:string|null;specializationId?:number|null;specializationCode?:string|null;specializationName?:string|null;curriculumCode?:string|null}
export interface Permission{id:number;code:string;name:string;description:string|null;isSystemPermission:boolean}
export interface Role{id:number;code:string;name:string;description:string|null;isSystemRole:boolean;permissions:Permission[];isAssignableGlobalRole:boolean;assignmentKind:string}
export interface AcademicProfile { userId:number; fullName:string; email:string|null; studentCode:string|null; departmentId:number|null; departmentName:string|null; majorId:number|null; majorName:string|null; status:string; reviewedBy:number|null; reviewedAt:string|null; rejectionReason:string|null; concurrencyToken:string|null; classCode?:string|null; specializationId?:number|null; specializationCode?:string|null; specializationName?:string|null; curriculumCode?:string|null }
export interface SecurityCatalogDraft{code:string;name:string;description:string|null}
export interface PermissionMatrix{roles:Role[];permissions:Permission[]}
export interface Audit{id:number;actorUserId:number|null;actorName?:string|null;action:string;entityType:string;entityId:string|null;entityDisplayName?:string|null;outcome:string;occurredAt:string;detailsJson:string|null}
export interface AccessEvent{id:number;userId:number|null;fullName:string|null;email:string|null;eventType:'LOGIN'|'LOGOUT';authenticationMethod:'PASSWORD'|'GOOGLE'|'UNKNOWN';outcome:'SUCCESS'|'FAILURE'|'DENIED';ipAddress:string|null;occurredAt:string}
export interface AccessEventQuery{search?:string;userId?:number;eventType?:'LOGIN'|'LOGOUT';outcome?:'SUCCESS'|'FAILURE'|'DENIED';fromUtc?:string;toUtc?:string;page?:number;pageSize?:number}
export interface UserDraft{departmentId:number|null;majorId:number|null;email:string;password:string;fullName:string;phone:string|null;studentCode:string|null;employeeCode:string|null;title:string|null;roleIds:number[]}
export interface AdminListQuery { search?: string; status?: string; role?: string; departmentId?: number; majorId?: number; page?: number; pageSize?: number }
export interface AuditListQuery extends AdminListQuery { actorUserId?: number; action?: string; entityType?: string; outcome?: string; fromUtc?: string; toUtc?: string }
export interface UserObligationItem { category: string; entityId: number; projectCode: string | null; projectTitle: string | null; roleOrScope: string; status: string; departmentId: number | null; departmentName: string | null }
export interface UserActiveObligations { userId: number; totalCount: number; teamMemberships: UserObligationItem[]; supervisions: UserObligationItem[]; gateReviews: UserObligationItem[]; evaluationsAndAppeals: UserObligationItem[]; impactedDepartmentIds: number[] }
export interface UserStatusActionPayload { reason?: string | null; acknowledgeObligations?: boolean }
export interface TemporaryPasswordResult { userId: number; temporaryPassword: string; mustChangePassword: boolean; expiresAt: string | null }
const query=(path:string, values:Record<string,string|number|undefined>)=>{const params=new URLSearchParams();Object.entries(values).forEach(([key,value])=>{if(value!==undefined&&value!=='')params.set(key,String(value))});return params.size?`${path}?${params}`:path}
export const getUsers=(token:string, filters:AdminListQuery={})=>httpGet<Page<UserAccount>>(query(endpoints.users,{search:filters.search,status:filters.status,role:filters.role,departmentId:filters.departmentId,majorId:filters.majorId,page:filters.page??1,pageSize:filters.pageSize??10}),{accessToken:token})
export const exportAdminUserAccounts=(filters:Pick<AdminListQuery,'search'|'status'|'role'|'departmentId'|'majorId'>,token:string,signal?:AbortSignal)=>httpGetBlob(query(`${endpoints.users}/export`,{search:filters.search,status:filters.status,role:filters.role,departmentId:filters.departmentId,majorId:filters.majorId}),{accessToken:token,signal})
export const getUser=(id:number,token:string)=>httpGet<UserAccount>(`${endpoints.users}/${id}`,{accessToken:token})
export const getUserActiveObligations=(id:number,token:string)=>httpGet<UserActiveObligations>(`${endpoints.users}/${id}/active-obligations`,{accessToken:token})
export const issueTemporaryPassword=(id:number,reason:string|null,token:string)=>httpPost<TemporaryPasswordResult>(`${endpoints.users}/${id}/temporary-password`,{reason},{accessToken:token})
export const updateAcademicProfile=(id:number,body:{departmentId:number|null;majorId:number|null;concurrencyToken:string},token:string)=>httpPatch<AcademicProfile>(`${endpoints.users}/${id}/academic-profile`,body,{accessToken:token})
export const getRoles=(token:string)=>httpGet<Page<Role>>(query(endpoints.securityRoles,{page:1,pageSize:100}),{accessToken:token})
export const getPermissions=(token:string)=>httpGet<Page<Permission>>(query(endpoints.securityPermissions,{page:1,pageSize:100}),{accessToken:token})
export const getPermissionMatrix=(token:string)=>httpGet<PermissionMatrix>(`${endpoints.securityPermissions}/matrix`,{accessToken:token})
export const getAudit=(token:string, filters:AuditListQuery={})=>httpGet<Page<Audit>>(query(endpoints.securityAuditLogs,{actorUserId:filters.actorUserId,action:filters.action,entityType:filters.entityType,outcome:filters.outcome,fromUtc:filters.fromUtc,toUtc:filters.toUtc,page:filters.page??1,pageSize:filters.pageSize??10}),{accessToken:token})
export const getAccessEvents=(token:string, filters:AccessEventQuery={}, signal?:AbortSignal)=>httpGet<Page<AccessEvent>>(query(endpoints.securityAccessEvents,{search:filters.search,userId:filters.userId,eventType:filters.eventType,outcome:filters.outcome,fromUtc:filters.fromUtc,toUtc:filters.toUtc,page:filters.page??1,pageSize:filters.pageSize??10}),{accessToken:token,signal})
export interface UpdateUserPayload{fullName:string;phone:string|null;studentCode:string|null;employeeCode:string|null;title:string|null;departmentId:number|null;majorId:number|null;concurrencyToken?:string|null}
export const createUser=(draft:UserDraft,token:string)=>httpPost<UserAccount>(endpoints.users,draft,{accessToken:token})
export const updateUser=(id:number,body:UpdateUserPayload,token:string)=>httpPut<UserAccount>(`${endpoints.users}/${id}`,body,{accessToken:token})
export const importUsers=(accounts:UserDraft[],token:string)=>httpPost<UserAccount[]>(`${endpoints.users}/import`,{accounts},{accessToken:token})
export const setUserStatus=(id:number,status:UserAccount['status'],token:string,body?:UserStatusActionPayload)=>httpPatch<UserAccount>(`${endpoints.users}/${id}/status`,{status,...body},{accessToken:token})
export const activateUser=(id:number,token:string)=>httpPost<UserAccount>(`${endpoints.users}/${id}/activate`,{}, {accessToken:token})
export const deactivateUser=(id:number,token:string,body?:UserStatusActionPayload)=>httpPost<UserAccount>(`${endpoints.users}/${id}/deactivate`,body??{}, {accessToken:token})
export const blockUser=(id:number,token:string,body?:UserStatusActionPayload)=>httpPost<UserAccount>(`${endpoints.users}/${id}/block`,body??{}, {accessToken:token})
export const unblockUser=(id:number,token:string)=>httpPost<UserAccount>(`${endpoints.users}/${id}/unblock`,{}, {accessToken:token})
export const assignRole=(userId:number,roleId:number,token:string)=>httpPut<void>(`${endpoints.users}/${userId}/roles/${roleId}`,{}, {accessToken:token})
export const removeRole=(userId:number,roleId:number,token:string)=>httpDelete<void>(`${endpoints.users}/${userId}/roles/${roleId}`,{accessToken:token})
export const replacePermissions=(roleId:number,permissionIds:number[],token:string)=>httpPut<Role>(`${endpoints.securityRoles}/${roleId}/permissions`,{permissionIds},{accessToken:token})
export const createRole=(draft:SecurityCatalogDraft,token:string)=>httpPost<Role>(endpoints.securityRoles,draft,{accessToken:token})
export const updateRole=(id:number,draft:SecurityCatalogDraft,token:string)=>httpPut<Role>(`${endpoints.securityRoles}/${id}`,draft,{accessToken:token})
export const deleteRole=(id:number,token:string)=>httpDelete<void>(`${endpoints.securityRoles}/${id}`,{accessToken:token})
export const createPermission=(draft:SecurityCatalogDraft,token:string)=>httpPost<Permission>(endpoints.securityPermissions,draft,{accessToken:token})
export const updatePermission=(id:number,draft:SecurityCatalogDraft,token:string)=>httpPut<Permission>(`${endpoints.securityPermissions}/${id}`,draft,{accessToken:token})
export const deletePermission=(id:number,token:string)=>httpDelete<void>(`${endpoints.securityPermissions}/${id}`,{accessToken:token})
