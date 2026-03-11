const { haversineDistanceMeters } = require('../src/utils/haversine');

describe('haversineDistanceMeters', () => {
  test('distance is near zero for same coordinates', () => {
    const distance = haversineDistanceMeters(6.9271, 79.8612, 6.9271, 79.8612);
    expect(distance).toBeLessThan(1);
  });

  test('distance is positive for different coordinates', () => {
    const distance = haversineDistanceMeters(6.9271, 79.8612, 6.9, 79.8);
    expect(distance).toBeGreaterThan(1000);
  });
});
