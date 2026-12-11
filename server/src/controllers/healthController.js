export function createHealthController(roomManager) {
  return {
    getHealth(_req, res) {
      res.status(200).json({
        status: 'ok',
        service: 'cinesync-server',
        uptimeSeconds: Math.floor(process.uptime()),
        activeRooms: roomManager.getRoomCount(),
        timestamp: new Date().toISOString(),
      });
    },
  };
}
