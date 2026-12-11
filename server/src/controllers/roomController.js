import { validateRoomCode } from '../utils/validation.js';

export function createRoomController(roomManager) {
  return {
    getRoomStatus(req, res) {
      const validation = validateRoomCode(req.params.code);
      if (!validation.valid) {
        return res.status(400).json({
          exists: false,
          hasSpace: false,
          error: validation.error,
        });
      }

      const status = roomManager.getPublicRoomStatus(validation.value);
      if (!status.exists) {
        return res.status(404).json({
          exists: false,
          hasSpace: false,
          error: 'Room not found.',
        });
      }

      return res.status(200).json(status);
    },
  };
}
