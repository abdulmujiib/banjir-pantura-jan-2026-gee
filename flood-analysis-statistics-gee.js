// Define study area bounds using your coordinates
var bounds = ee.Geometry.Polygon([[
  [111.748694, -6.187739],
  [111.651431, -7.000569],
  [110.471789, -7.239250],
  [110.205647, -6.297725],
  [111.748694, -6.187739]
]]);

// Zoom to bounds
Map.centerObject(bounds, 10);

// Set map style
Map.setOptions('HYBRID');

// Sentinel-1 collection
var s1 = ee.ImageCollection('COPERNICUS/S1_GRD');

// Define baseline (normal water) period - December 2025
var baselineStart = '2026-01-01';
var baselineEnd = '2026-01-07';

// Define flood period - early January 2026
var floodStart = '2026-01-08';
var floodEnd = '2026-01-18';

// Get baseline water extent (normal conditions)
var baselineS1 = s1
  .filterBounds(bounds)
  .filterDate(baselineStart, baselineEnd)
  .filter(ee.Filter.eq('transmitterReceiverPolarisation', ['VV', 'VH']))
  .select('VV');

var baselineWater = baselineS1
  .reduce(ee.Reducer.percentile([10]))
  .clip(bounds)
  .focalMean(50, 'square', 'meters')
  .lt(-15)
  .rename('baseline_water');

Map.addLayer(baselineWater.selfMask(), { palette: 'blue' }, 'Baseline Water (Dec 2025)', false);

// Get current water extent (flood period)
var floodS1 = s1
  .filterBounds(bounds)
  .filterDate(floodStart, floodEnd)
  .filter(ee.Filter.eq('transmitterReceiverPolarisation', ['VV', 'VH']))
  .select('VV');

var floodWater = floodS1
  .reduce(ee.Reducer.percentile([10]))
  .clip(bounds)
  .focalMean(50, 'square', 'meters')
  .lt(-15)
  .rename('flood_water');

Map.addLayer(floodWater.selfMask(), { palette: 'cyan' }, 'Current Water (Jan 2026)', false);

// Detect flood: water present now but NOT in baseline
var flood = floodWater.and(baselineWater.not()).rename('flood');
Map.addLayer(flood.selfMask(), { palette: 'red' }, 'Flood Area', true);

// Permanent water: water in both periods
var permanentWater = floodWater.and(baselineWater).rename('permanent');
Map.addLayer(permanentWater.selfMask(), { palette: 'darkblue' }, 'Permanent Water', true);

// Calculate flood area in hectares
var floodAreaHa = flood.multiply(ee.Image.pixelArea()).divide(10000)
  .reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: bounds,
    scale: 10,
    maxPixels: 1e13
  });

print('Flood Area (Ha):', floodAreaHa.get('flood'));

// Calculate permanent water area
var permanentAreaHa = permanentWater.multiply(ee.Image.pixelArea()).divide(10000)
  .reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: bounds,
    scale: 10,
    maxPixels: 1e13
  });

print('Permanent Water Area (Ha):', permanentAreaHa.get('permanent'));

// Calculate total water area
var totalWaterAreaHa = floodWater.multiply(ee.Image.pixelArea()).divide(10000)
  .reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: bounds,
    scale: 10,
    maxPixels: 1e13
  });

print('Total Water Area (Ha):', totalWaterAreaHa.get('flood_water'));

// Calculate study area size
var studyAreaHa = ee.Number(bounds.area()).divide(10000);
print('Study Area (Ha):', studyAreaHa);

// Calculate flood percentage
var floodPercent = ee.Number(floodAreaHa.get('flood')).divide(studyAreaHa).multiply(100);
print('Flood Coverage (%):', floodPercent);

// Show border
Map.addLayer(ee.Image().paint(ee.FeatureCollection([ee.Feature(bounds)]), 0, 3), { palette: 'yellow' }, 'Boundary', true);

// Create summary statistics panel
var statsPanel = ui.Panel({
  style: {
    position: 'top-right',
    padding: '8px 15px',
    backgroundColor: 'white'
  }
});

var title = ui.Label({
  value: 'FLOOD STATISTICS',
  style: {
    fontWeight: 'bold',
    fontSize: '16px',
    margin: '0 0 10px 0'
  }
});

statsPanel.add(title);

// Function to add stat row
var addStat = function(label, value, color) {
  var panel = ui.Panel({
    widgets: [
      ui.Label({value: '●', style: {color: color || 'black', margin: '0 5px 0 0'}}),
      ui.Label({value: label + ':', style: {fontWeight: 'bold', width: '150px'}}),
      ui.Label({value: value, style: {stretch: 'horizontal'}})
    ],
    layout: ui.Panel.Layout.flow('horizontal'),
    style: {margin: '4px 0'}
  });
  statsPanel.add(panel);
};

// Evaluate and display statistics
floodAreaHa.get('flood').evaluate(function(flood){
  permanentAreaHa.get('permanent').evaluate(function(permanent){
    totalWaterAreaHa.get('flood_water').evaluate(function(total){
      studyAreaHa.evaluate(function(area){
        var floodPct = (flood / area * 100).toFixed(2);
        
        addStat('Flood Area', flood.toFixed(2) + ' Ha', 'orange');
        addStat('Permanent Water', permanent.toFixed(2) + ' Ha', 'darkblue');
        addStat('Total Water', total.toFixed(2) + ' Ha', 'cyan');
        addStat('Study Area', area.toFixed(2) + ' Ha', 'gray');
        addStat('Flood Coverage', floodPct + ' %', 'red');
        
        statsPanel.add(ui.Label({
          value: '━━━━━━━━━━━━━━━━',
          style: {margin: '8px 0 4px 0', color: 'gray'}
        }));
        
        addStat('Baseline Period', baselineStart + ' to ' + baselineEnd, 'blue');
        addStat('Flood Period', floodStart + ' to ' + floodEnd, 'red');
      });
    });
  });
});

Map.add(statsPanel);

// Legend
var legend = ui.Panel({
  style: {
    position: 'bottom-left',
    padding: '8px 15px',
    backgroundColor: 'white'
  }
});

legend.add(ui.Label({
  value: 'LEGEND',
  style: {fontWeight: 'bold', fontSize: '14px', margin: '0 0 8px 0'}
}));

var addLegendRow = function(color, name) {
  var colorBox = ui.Label({
    style: {
      backgroundColor: color,
      padding: '8px',
      margin: '0 8px 0 0',
      border: '1px solid black'
    }
  });
  
  var description = ui.Label({
    value: name,
    style: {margin: '0'}
  });
  
  legend.add(ui.Panel({
    widgets: [colorBox, description],
    layout: ui.Panel.Layout.Flow('horizontal'),
    style: {margin: '4px 0'}
  }));
};

addLegendRow('red', 'Flood Area (New water)');
addLegendRow('darkblue', 'Permanent Water');
addLegendRow('yellow', 'Study Boundary');

Map.add(legend);

// Print data availability
print('Baseline images available:', baselineS1.size());
print('Flood period images available:', floodS1.size());
