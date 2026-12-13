// eslint-disable-next-line no-unused-vars
import { QzoneFriendService } from '@main/services/qzone/friend'
import { ServiceNames } from '@main/services/service-manager'
import { verifyGroupLogin } from '@main/services/qzone/group-login'
import { IPC_FRIEND } from '@shared/ipc-channels'

export function createFriendHandlers(service) {
  /** @type {QzoneFriendService} */
  const friendService = service.get(ServiceNames.FRIEND)

  return {
    [IPC_FRIEND.GET_FRIEND_LIST]: async (_, { payload, headers }) => {
      return friendService.getFriendList(payload, headers)
    },
    [IPC_FRIEND.GET_QQ_FRIENDS]: async (_, { payload, headers }) => {
      return friendService.getQQFriends(payload, headers)
    },
    [IPC_FRIEND.GET_QQ_GROUPS]: async (_, { payload, headers }) => {
      return friendService.getQQGroups(payload, headers)
    },
    [IPC_FRIEND.GROUP_LOGIN]: verifyGroupLogin,
    [IPC_FRIEND.GET_GROUP_PAGE]: (_, { payload, headers }) =>
      friendService.getGroupPage(payload, headers),
    [IPC_FRIEND.GET_QQ_GROUP_MEMBERS]: async (_, { payload, headers }) => {
      return friendService.getQQGroupMembers(payload, headers)
    }
  }
}
