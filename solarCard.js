class SolarCard extends HTMLElement {
  static getStubConfig() {
    return {
      grid: {
        grid_icon: "mdi:flash",
        grid_disconected_icon: "mdi:flash-off",
        grid_import_power: "sensor.grid_power",
        grid_connected: "sensor.grid_connected",
        grid_status: "sensor.grid_status"
      },
      PV: {
        inverters_num: 2,
        pvs_width: 100,
        pv_power: "sensor.pv_power",
        pv_current: "sensor.total_pv_current",
        power: ["sensor.solar_inverter1_pv_energy", "sensor.solar_inverter2_pv_energy"],
        current: ["sensor.solar_current_1", "sensor.solar_current_2"],
        ids: ["sensor.solar_id_1", "sensor.solar_id_2"]
      },
      battery: {
        icon: "mdi:battery",
        labels_width: "100px",
        charging_power: "sensor.battery_charging_power",
        charging_current: "sensor.battery_charging_current",
        percentage: "sensor.battery_percentage",
        voltage: "sensor.battery_voltage",
        capacity_kwh: "sensor.capacity_kwh"
      },
      fans: {
        in1_fan: "sensor.in1_fan",           // IN fan 1 (bottom row, left)
        in2_fan: "sensor.in2_fan",           // IN fan 2 (bottom row, right)
        out1_fan: "sensor.up_fan",           // OUT fan 1 (top row, left)
        out2_fan: "sensor.left_fan",         // OUT fan 2 (top row, middle)
        out3_fan: "sensor.right_fan"         // OUT fan 3 (top row, right)
      },
      entity: "switch.geridtosolarswitch",
      house_icon: "mdi:home",
      house_consumption: "sensor.grid_power",
      house_energy_meter: "sensor.3phase_clamp_meter_relay_power",
      house_total_power_meter: "sensor.3phase_clamp_meter_relay_energy",
      solarPowerIcon: "mdi:solar-power",
      nightIcon: "mdi:weather-night",
      today_production: "sensor.today_pv_energy",
      horizontalLineLength: 70,
      icon_size: 32,
      font_size: 12,
      inverter_image_width: "100px",
      inverter_image_hight: "200px"
    };
  }

  static getConfigElement() {
    return document.createElement("solar-card-editor");
  }

  constructor() {
    super();
    this.solarPanelItems = [];
    this._animations = [];
    this._animationRunning = false;
    this._cachedElements = {};
    
    // Animation properties (like in original)
    this.verticalSpeed = 0.4;
    this.dotColor = "rgba(0,255,0,0.9)";
    
    // Color constants
    this.COLORS = {
      GRID_CONNECTED: "rgba(16, 173, 37, 0.9)",
      GRID_DISCONNECTED: "rgba(255, 15, 110, 0.9)",
      GRID_IMPORTING: "rgba(70, 24, 196, 0.9)",
      GRID_NEUTRAL: "rgba(182, 179, 26, 0.9)",
      GRID_ACTIVE: "rgba(202, 39, 167, 0.9)",
      PV_ACTIVE: "rgba(171, 221, 35, 0.9)",
      PV_INACTIVE: "rgba(172, 179, 172, 0.9)",
      PV_ICON_ACTIVE: "rgba(235, 149, 21, 0.9)",
      PV_TEXT_ACTIVE: "rgba(10, 202, 170, 0.9)",
      PV_TEXT_INACTIVE: "rgba(119, 129, 124, 0.9)",
      BATTERY_CHARGING: "rgba(0, 255, 0, 0.7)",
      BATTERY_DISCHARGING: "rgba(167, 57, 57, 0.7)",
      BATTERY_CHARGE_POSITIVE: "rgba(23, 161, 5, 0.9)",
      BATTERY_CHARGE_NEGATIVE: "rgba(241, 82, 8, 0.9)",
      FAN_ON: "rgba(0, 255, 0, 1)",          // Bright green for IN fans
      FAN_OFF: "rgba(100, 100, 100, 0.5)",  // Gray for OFF fans
      FAN_SPECIAL: "rgba(38, 62, 129, 1)",    // Bright red for OUT fans
      HOUSE_ACTIVE: "rgba(24, 196, 139, 0.9)",
      SWITCH_ON: "rgba(0,255,0,.9)",
      SWITCH_OFF: "rgba(255,55,60,.9)",
      DOT_NEUTRAL: "rgba(45, 70, 75, 0.9)",
      LINE_COLOR: "#ccc",
      BORDER_COLOR: "#FFFFCC",
      PRODUCTION_COLOR: "rgba(241, 82, 8, 0.9)"
    };
  }

  connectedCallback() {
  // Add CSS animation for fan rotation
  if (!document.getElementById('fan-rotation-style')) {
    const style = document.createElement('style');
    style.id = 'fan-rotation-style';
    style.textContent = `
      @keyframes fanRotate {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      .fan-spinning {
        animation: fanRotate 1s linear infinite !important;
        transform-origin: 10px 10px !important;
      }
    `;
    document.head.appendChild(style);
  }
}

  disconnectedCallback() {
    // Lifecycle hook when element is removed from DOM
    // Clean up animations and event listeners
    if (this._animations) {
      this._animations.forEach(animation => {
        animation.active = false;
        if (animation.frameId) {
          cancelAnimationFrame(animation.frameId);
        }
      });
      this._animations = [];
    }
  }

  setConfig(config) {
    // Validate required configuration
    if (!config.grid?.grid_import_power) {
      throw new Error("grid.grid_import_power is required");
    }
    if (!config.PV?.pv_power) {
      throw new Error("PV.pv_power is required");
    }
    
    // Set defaults and merge with provided config
    this._config = {
      horizontalLineLength: 70,
      icon_size: 32,
      font_size: 12,
      inverter_image_width: "100px",
      inverter_image_hight: "200px",
      ...config
    };
  }

  set hass(hass) {
    this._hass = hass;

    if (!this.content) {
      this._renderCard();
    } else {
      this._updateElectric();
      this._updateSolar();
    }
  }

  // Helper method for safe state access
  _getSafeState(entityId, defaultValue = 0) {
    const state = this._hass?.states?.[entityId];
    if (!state) return defaultValue;
    
    const value = parseFloat(state.state);
    return isNaN(value) ? defaultValue : value;
  }

  // Helper method for safe state object access
  _getSafeStateObject(entityId) {
    return this._hass?.states?.[entityId] || null;
  }

  // Helper method for updating text content
  _updateTextContent(container, className, text, fontSize = "12px", color = "#fff") {
    let textSpan = container.querySelector(`.${className}`);
    
    if (!textSpan) {
      textSpan = document.createElement("span");
      textSpan.classList.add(className);
      textSpan.style.marginLeft = "8px";
      textSpan.style.fontSize = fontSize;
      container.appendChild(textSpan);
    }
    
    textSpan.textContent = text;
    textSpan.style.color = color;
    return textSpan;
  }

  // Create animated dot with individual animation loop (like original)
  _createAnimatedDot(container, isVertical, speed = 0.4, color = "rgba(0,255,0,0.9)") {
    const dot = document.createElement("div");
    dot.style.position = "absolute";
    dot.style.width = "10px";  // Slightly larger
    dot.style.height = "10px";
    dot.style.backgroundColor = color;
    dot.style.borderRadius = "50%";
    dot.style.top = isVertical ? "0px" : "-4px";
    dot.style.left = isVertical ? "-4px" : "0px";
    dot.style.boxShadow = `0 0 12px ${color}, 0 0 6px ${color}`;  // Pulsing glow
    
    container.appendChild(dot);
    
    // Create animation object with its own loop
    const animation = {
      position: 0,
      maxPosition: isVertical ? 36 : parseFloat(this._config.horizontalLineLength || 70),
      speed: speed,
      active: true,
      frameId: null,
      dot: dot,
      isVertical: isVertical,
      color: color
    };
    
    // Start individual animation loop
    const animate = () => {
      if (!animation.active) return;
      
      animation.position += animation.speed;
      if (animation.position > animation.maxPosition) {
        animation.position = 0;
      }
      if (animation.position < 0) {
        animation.position = animation.maxPosition;
      }
      
      if (animation.isVertical) {
        animation.dot.style.top = `${animation.position}px`;
      } else {
        animation.dot.style.left = `${animation.position}px`;
      }
      
      animation.frameId = requestAnimationFrame(animate);
    };
    
    // Start the animation
    animate();
    
    this._animations.push(animation);
    return animation;
  }

  // Update animation properties
  _updateAnimationProperties(animation, speed, color) {
    if (animation) {
      animation.speed = speed;
      animation.color = color;
      animation.dot.style.backgroundColor = color;
    }
  }


  _renderCard() {
    // Main container for the card
    this.content = document.createElement("div");
    this.content.style.display = "flex";
    this.content.style.flexDirection = "column";
    this.content.style.alignItems = "center";
    this.content.style.justifyContent = "center";
    this.content.style.gap = "5px";  // Reduced spacing for compact layout
    this.content.style.backgroundColor = "#1a1a1a";  // Darker, richer background
    this.content.style.padding = "10px";  // Reduced padding for phone
    this.content.style.borderRadius = "16px";  // Smoother corners
    this.content.style.boxShadow = "0 8px 32px rgba(0, 0, 0, 0.4)";  // Deeper shadow
    this.content.style.border = "1px solid rgba(255, 255, 255, 0.1)";  // Subtle border
    this.content.style.maxWidth = "100%";  // Prevent overflow
    this.content.style.boxSizing = "border-box";  // Include padding in width calculation
    this.content.style.overflow = "hidden";  // Prevent horizontal scroll
    this.appendChild(this.content);

    // Create card sections
    this.content.appendChild(this._createTopRowWithSolarItems());
    this.content.appendChild(this._createProductionRow());
    this.content.appendChild(this._createMiddleContent());
    this.content.appendChild(this._createBottomContent());

    // Cache elements for better performance
    this._cacheElements();

    // Initial updates
    this._updateElectric();
    this._updateSolar();
  }

  _cacheElements() {
    this._cachedElements = {
      electricIcon: this.electricIcon?.querySelector("ha-icon"),
      solarIcon: this.solarContainer?.querySelector("ha-icon"),
      houseIcon: this.house?.querySelector("ha-icon"),
      batteryIcon: this.batteryRectangle?.querySelector("ha-icon")
    };
  }

  _createProductionRow() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "row";
    container.style.alignItems = "center";
    container.style.justifyContent = "space-between";
    container.style.gap = "0px";
    container.style.width = "100%";
    container.style.maxWidth = "100%";
    container.style.boxSizing = "border-box";

    // Section 1: Left placeholder - smaller for phone
    container.appendChild(this._createPlaceholder("45px", "28px"));

    // Section 2: Left placeholder
    container.appendChild(this._createPlaceholder("45px", "28px"));

    // Section 3: Production rectangle (center) - smaller
    this.productionRectangle = this._createHollowRectangle("Production", false, this.COLORS.PRODUCTION_COLOR, "110px", "28px", "18px");
    container.appendChild(this.productionRectangle);

    // Section 4: Right placeholder
    container.appendChild(this._createPlaceholder("45px", "28px"));

    // Section 5: Right placeholder
    container.appendChild(this._createPlaceholder("45px", "28px"));

    return container;
  }

  _createMiddleContent() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "row";
    container.style.alignItems = "flex-start";  // Align from top instead of center
    container.style.gap = "8px";  // Better gap for spacing
    container.style.width = "100%";
    container.style.maxWidth = "100%";
    container.style.boxSizing = "border-box";
    container.style.justifyContent = "center";  // Center everything
    container.style.padding = "0 5px";  // Add padding to prevent edge trimming

    // 5 vertical sections for symmetry
    container.appendChild(this._createLeftSection());      // Section 1: Grid/Electric
    container.appendChild(this._createLeftLineSection());  // Section 2: Left connection line
    container.appendChild(this._createMiddleSection());    // Section 3: Solar/Inverter (center)
    container.appendChild(this._createRightLineSection()); // Section 4: Right connection line
    container.appendChild(this._createRightSection());     // Section 5: House

    return container;
  }

  _createPlaceholder(width = "80px", height = "60px") {
    const placeholder = document.createElement("div");
    placeholder.style.width = width;
    placeholder.style.height = height;
    placeholder.style.visibility = "hidden"; // Takes up space but invisible
    return placeholder;
  }

  _createLeftSection() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.alignItems = "center";
    container.style.gap = "3px";  // Reduced gap
    container.style.flex = "0 0 auto";  // Don't grow or shrink

    container.appendChild(this._createPlaceholder("50px", "50px"));  // Top spacing
    container.appendChild(this._createPlaceholder("50px", "50px"));
    container.appendChild(this._createPlaceholder("50px", "50px"));  // Move icon down one section

    this.electricIcon = this._createIcon(this._config.grid.grid_icon || "mdi:flash", "50px", "50px");  // Better icon size
    if (this._config.entity) {
      this.electricIcon.addEventListener("dblclick", () => this._handleClick(this._config.entity));
    }
    container.appendChild(this.electricIcon);

    // Create switch indicator dot
    this.electicityToSolarDot = this._createDot("12px", "12px", this.COLORS.DOT_NEUTRAL);
    container.appendChild(this.electicityToSolarDot);

    // Create fan indicators
    container.appendChild(this._createFanIndicators());

    return container;
  }

  _createLeftLineSection() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.alignItems = "center";
    container.style.justifyContent = "flex-start";
    container.style.gap = "3px";  // Reduced gap
    container.style.flex = "0 0 auto";  // Don't grow or shrink

    // Add matching placeholders to align line with icons
    container.appendChild(this._createPlaceholder("10px", "50px"));  // Match icons
    container.appendChild(this._createPlaceholder("10px", "50px"));
    container.appendChild(this._createPlaceholder("10px", "50px"));  // Match third placeholder

    // Create container for the line at icon height - positioned to center with electric icon
    const lineContainer = document.createElement("div");
    lineContainer.style.display = "flex";
    lineContainer.style.alignItems = "center";
    lineContainer.style.height = "50px";  // Match icon height
    lineContainer.style.justifyContent = "center";

    const line = this._createHorizontalLineWithDot(true);
    lineContainer.appendChild(line);

    container.appendChild(lineContainer);

    return container;
  }

  _createFanIndicators() {
    const mainContainer = document.createElement("div");
    mainContainer.style.display = "flex";
    mainContainer.style.flexDirection = "column";
    mainContainer.style.alignItems = "center";
    mainContainer.style.gap = "6px";

    // OUT fans row (3 fans) - TOP ROW
    const outFanContainer = document.createElement("div");
    outFanContainer.style.display = "flex";
    outFanContainer.style.flexDirection = "row";
    outFanContainer.style.alignItems = "center";
    outFanContainer.style.gap = "8px";

    this.out1FanIcon = this._createFanIcon("20px");
    this.out2FanIcon = this._createFanIcon("20px");
    this.out3FanIcon = this._createFanIcon("20px");

    outFanContainer.appendChild(this.out1FanIcon);
    outFanContainer.appendChild(this.out2FanIcon);
    outFanContainer.appendChild(this.out3FanIcon);

    // IN fans row (2 fans) - BOTTOM ROW
    const inFanContainer = document.createElement("div");
    inFanContainer.style.display = "flex";
    inFanContainer.style.flexDirection = "row";
    inFanContainer.style.alignItems = "center";
    inFanContainer.style.gap = "8px";

    this.in1FanIcon = this._createFanIcon("20px");
    this.in2FanIcon = this._createFanIcon("20px");

    inFanContainer.appendChild(this.in1FanIcon);
    inFanContainer.appendChild(this.in2FanIcon);

    mainContainer.appendChild(outFanContainer);
    mainContainer.appendChild(inFanContainer);

    return mainContainer;
  }

  _createFanIcon(size = "20px") {
  const fanContainer = document.createElement("div");
  fanContainer.style.width = size;
  fanContainer.style.height = size;
  fanContainer.style.display = "inline-block";  // inline-block instead of flex
  fanContainer.style.transformOrigin = '80% 80%';  // Percentage-based center
  fanContainer.style.lineHeight = "0";  // Remove any line-height spacing
  
  const icon = document.createElement("ha-icon");
  icon.setAttribute("icon", "mdi:fan");
  icon.style.width = size;
  icon.style.height = size;
  icon.style.color = this.COLORS.DOT_NEUTRAL;
  icon.style.setProperty('--mdc-icon-size', size);
  icon.style.display = "block";  // Block to remove inline spacing
  icon.style.margin = "0";
  icon.style.padding = "0";

  fanContainer.appendChild(icon);
  return fanContainer;
}
  _createDot(width, height, color) {
    const dot = document.createElement("div");
    dot.style.width = width;
    dot.style.height = height;
    dot.style.display = "flex";
    dot.style.alignItems = "center";
    dot.style.justifyContent = "center";
    dot.style.backgroundColor = color;
    dot.style.borderRadius = "50%";
    return dot;
  }

  _createMiddleSection() {
    const middleGroup = document.createElement("div");
    middleGroup.style.display = "flex";
    middleGroup.style.flexDirection = "column";
    middleGroup.style.alignItems = "center";
    middleGroup.style.gap = "0px";

    this.solarContainer = this._createIcon(this._config.solarPowerIcon || "mdi:solar-power");
    middleGroup.appendChild(this.solarContainer);

    const topLineContainer = this._createUpperVerticalLine();
    middleGroup.appendChild(topLineContainer);

    const imageWidth = this._config.inverter_image_width || "100px";
    const imageHeight = this._config.inverter_image_hight || "200px";
    this.mppSolarImg = this._createIconWithImage(imageWidth, imageHeight);
    middleGroup.appendChild(this.mppSolarImg);

    const lowerLineContainer = this._createLowerVerticalLine();
    middleGroup.appendChild(lowerLineContainer);

    return middleGroup;
  }

  _createRightLineSection() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.alignItems = "center";
    container.style.justifyContent = "flex-start";
    container.style.gap = "3px";  // Reduced gap
    container.style.flex = "0 0 auto";  // Don't grow or shrink

    // Add matching placeholders to align line with icons
    container.appendChild(this._createPlaceholder("10px", "50px"));  // Match icons
    container.appendChild(this._createPlaceholder("10px", "50px"));
    container.appendChild(this._createPlaceholder("10px", "50px"));  // Match third placeholder

    // Create container for the line at icon height - positioned to center with house icon
    const lineContainer = document.createElement("div");
    lineContainer.style.display = "flex";
    lineContainer.style.alignItems = "center";
    lineContainer.style.height = "60px";  // Match house icon height
    lineContainer.style.justifyContent = "center";

    const line = this._createHorizontalLineWithDot(false);
    lineContainer.appendChild(line);

    container.appendChild(lineContainer);

    return container;
  }

  _createRightSection() {
    const houseContainer = document.createElement("div");
    houseContainer.style.display = "flex";
    houseContainer.style.flexDirection = "column";
    houseContainer.style.alignItems = "center";
    houseContainer.style.gap = "3px";  // Reduced gap
    houseContainer.style.flex = "0 0 auto";  // Don't grow or shrink

    // Top placeholders to match left section
    houseContainer.appendChild(this._createPlaceholder("50px", "50px"));
    houseContainer.appendChild(this._createPlaceholder("50px", "50px"));
    houseContainer.appendChild(this._createPlaceholder("50px", "50px"));  // Move icon down one section

    // Main house icon with consumption values
    const houseIconContainer = document.createElement("div");
    houseIconContainer.style.display = "flex";
    houseIconContainer.style.flexDirection = "column";
    houseIconContainer.style.alignItems = "center";
    houseIconContainer.style.gap = "2px";

    this.house = this._createIcon(this._config.house_icon || "mdi:home", "60px", "60px");
    houseIconContainer.appendChild(this.house);

    // House consumption text (below icon)
    this.houseConsumptionText = document.createElement("div");
    this.houseConsumptionText.style.fontSize = "13px";
    this.houseConsumptionText.style.fontWeight = "600";
    this.houseConsumptionText.style.color = "rgba(182, 179, 26, 0.9)";
    this.houseConsumptionText.style.textAlign = "center";
    this.houseConsumptionText.innerText = "0 W";
    houseIconContainer.appendChild(this.houseConsumptionText);

    // Total power meter text (below house consumption)
    this.TotalPowerMeter = document.createElement("div");
    this.TotalPowerMeter.style.fontSize = "13px";
    this.TotalPowerMeter.style.fontWeight = "600";
    this.TotalPowerMeter.style.color = this.COLORS.PRODUCTION_COLOR;
    this.TotalPowerMeter.style.textAlign = "center";
    this.TotalPowerMeter.innerText = "0 W";
    houseIconContainer.appendChild(this.TotalPowerMeter);

    houseContainer.appendChild(houseIconContainer);

    // Placeholder to match switch dot on left
    houseContainer.appendChild(this._createPlaceholder("12px", "12px"));

    // Placeholder to match fan indicators section on left
    houseContainer.appendChild(this._createPlaceholder("50px", "40px"));

    return houseContainer;
  }

  _createUpperVerticalLine() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "row";
    container.style.alignItems = "center";
    container.style.gap = "0px";
    container.style.transform = "translateX(25px)";

    this.upperVerticalLine = this._createVerticalLineWithDot(false);
    container.appendChild(this.upperVerticalLine);

    const pvCurrentObj = this._getSafeStateObject(this._config.PV.pv_current);
    if (pvCurrentObj) {
      const pvCurrent = Math.round(pvCurrentObj.state) + "A";
      this.totalPVcurrent = this._createHollowRectangle(pvCurrent, false, this.COLORS.PRODUCTION_COLOR, "30px", "30px", "10px");
      container.appendChild(this.totalPVcurrent);
    }

    return container;
  }

  _createLowerVerticalLine() {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "row";
    container.style.alignItems = "center";
    container.style.gap = "0px";
    container.style.transform = "translateX(25px)";

    this.lowerVerticalLine = this._createVerticalLineWithDot(true);
    container.appendChild(this.lowerVerticalLine);

    const chargingCurrentObj = this._getSafeStateObject(this._config.battery.charging_current);
    if (chargingCurrentObj) {
      const rawValue = parseFloat(chargingCurrentObj.state);
      const formattedValue = rawValue.toFixed(2);
      const battChargeCurrent = formattedValue + "A";
      
      this.chargeCurrent = this._createHollowRectangle(battChargeCurrent, false, this.COLORS.PRODUCTION_COLOR, "50px", "30px", "10px");
      container.appendChild(this.chargeCurrent);
    }

    return container;
  }

  _createBottomContent() {
    const batteryContainer = document.createElement("div");
    batteryContainer.style.display = "flex";
    batteryContainer.style.flexDirection = "row";
    batteryContainer.style.alignItems = "center";
    batteryContainer.style.gap = "0px";
    batteryContainer.style.width = "100%";
    batteryContainer.style.maxWidth = "100%";
    batteryContainer.style.boxSizing = "border-box";
    batteryContainer.style.justifyContent = "space-between";

    const batteryLabelsWidth = this._config.battery.labels_width || "45px";

    // Section 1: Left placeholder - smaller for phone
    batteryContainer.appendChild(this._createPlaceholder("50px", "60px"));

    // Section 2: Left placeholder
    batteryContainer.appendChild(this._createPlaceholder("50px", "60px"));

    // Section 3: Battery (center) - Visual battery indicator
    const batteryCenterSection = document.createElement("div");
    batteryCenterSection.style.display = "flex";
    batteryCenterSection.style.flexDirection = "row";
    batteryCenterSection.style.alignItems = "center";
    batteryCenterSection.style.gap = "5px";  // Reduced gap

    // Left side - Battery percentage and capacity labels
    const leftLabelsContainer = document.createElement("div");
    leftLabelsContainer.style.display = "flex";
    leftLabelsContainer.style.flexDirection = "column";
    leftLabelsContainer.style.gap = "0px";

    this.batteryPercentage = this._createHollowRectangle("Battery", false, this.COLORS.PRODUCTION_COLOR, batteryLabelsWidth, "28px", "13px");
    leftLabelsContainer.appendChild(this.batteryPercentage);

    this.batteryCapacityLabel = this._createHollowRectangle("0 kWh", false, "rgba(100, 180, 255, 0.9)", "65px", "28px", "11px");
    this.batteryCapacityLabel.style.marginLeft = "-30px";  // Move capacity label to the left
    leftLabelsContainer.appendChild(this.batteryCapacityLabel);

    batteryCenterSection.appendChild(leftLabelsContainer);

    // Create visual battery indicator instead of icon
    this.batteryVisual = this._createBatteryVisual();
    this.batteryVisual.style.marginLeft = "5px";  // Shift battery left to center with vertical line
    batteryCenterSection.appendChild(this.batteryVisual);

    if (this._config.battery?.percentage) {
      const showBatteryHistory = () => this._showMoreInfo(this._config.battery.percentage);
      this.batteryVisual.style.cursor = "pointer";
      this.batteryPercentage.style.cursor = "pointer";
      this.batteryPercentage.style.marginLeft = "-25px";
      this.batteryVisual.addEventListener("click", showBatteryHistory);
      this.batteryPercentage.addEventListener("click", showBatteryHistory);
    }

    if (this._config.entity) {
      this.batteryVisual.addEventListener("dblclick", () => this._handleClick(this._config.entity));
    }

    this.batteryVoltage = this._createHollowRectangle("Battery", false, this.COLORS.PRODUCTION_COLOR, batteryLabelsWidth, "28px", "13px");
    batteryCenterSection.appendChild(this.batteryVoltage);

    batteryContainer.appendChild(batteryCenterSection);

    // Section 4: Right placeholder
    batteryContainer.appendChild(this._createPlaceholder("50px", "60px"));

    // Section 5: Right placeholder
    batteryContainer.appendChild(this._createPlaceholder("50px", "60px"));

    return batteryContainer;
  }

  _createTopRowWithSolarItems() {
    const rowContainer = document.createElement("div");
    rowContainer.style.display = "flex";
    rowContainer.style.justifyContent = "space-around";
    rowContainer.style.alignItems = "center";
    rowContainer.style.marginBottom = "10px";

    const pvWidth = this._config.PV.pvs_width || 100;
    const items = this._config.PV.inverters_num || 2;

    for (let i = 1; i <= items; i++) {
      const solarItem = this._createSolarItem(i, pvWidth);
      rowContainer.appendChild(solarItem);
    }

    return rowContainer;
  }

  _createSolarItem(itemNumber, width) {
    const solarItem = document.createElement("div");
    solarItem.style.display = "flex";
    solarItem.style.flexDirection = "column";
    solarItem.style.alignItems = "center";
    solarItem.style.width = `${width}px`;
    solarItem.style.textAlign = "center";

    const solarLabel0 = document.createElement("span");
    solarLabel0.textContent = `Solar ${itemNumber}`;
    solarLabel0.style.fontSize = "8px";
    solarLabel0.style.marginTop = "8px";
    solarItem.appendChild(solarLabel0);

    const iconSize = this._config.icon_size || 32;
    const solarIcon = document.createElement("ha-icon");
    solarIcon.setAttribute("icon", "mdi:solar-panel");
    solarIcon.style.fontSize = `${iconSize}px`;
    solarIcon.style.color = "#ffcc00";
    solarItem.appendChild(solarIcon);

    const solarLabel = document.createElement("span");
    solarLabel.textContent = `Solar ${itemNumber}`;
    solarLabel.style.fontSize = "10px";
    solarLabel.style.marginTop = "8px";
    solarItem.appendChild(solarLabel);

    const solarLabel2 = document.createElement("span");
    solarLabel2.textContent = `Solar ${itemNumber}`;
    solarLabel2.style.fontSize = "10px";
    solarLabel2.style.marginTop = "8px";
    solarItem.appendChild(solarLabel2);

    this.solarPanelItems.push({ 
      label0: solarLabel0, 
      label: solarLabel, 
      label2: solarLabel2, 
      icon: solarIcon, 
      sensorKey: `${itemNumber - 1}` 
    });

    return solarItem;
  }

  _createBatteryVisual() {
    const batteryContainer = document.createElement("div");
    batteryContainer.style.position = "relative";
    batteryContainer.style.width = "70px";
    batteryContainer.style.height = "100px";
    batteryContainer.style.display = "flex";
    batteryContainer.style.flexDirection = "column";
    batteryContainer.style.alignItems = "center";
    batteryContainer.style.justifyContent = "center";

    // Battery terminal (positive tip at top)
    const terminal = document.createElement("div");
    terminal.style.width = "25px";
    terminal.style.height = "6px";
    terminal.style.backgroundColor = "rgba(255, 255, 255, 0.5)";
    terminal.style.borderRadius = "3px 3px 0 0";
    terminal.style.marginBottom = "0";
    batteryContainer.appendChild(terminal);

    // Battery body - compact for phone
    const batteryBody = document.createElement("div");
    batteryBody.style.position = "relative";
    batteryBody.style.width = "55px";
    batteryBody.style.height = "90px";
    batteryBody.style.border = "2px solid rgba(255, 255, 255, 0.5)";
    batteryBody.style.borderRadius = "6px";
    batteryBody.style.backgroundColor = "rgba(20, 20, 20, 0.8)";
    batteryBody.style.overflow = "hidden";
    batteryBody.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.4), inset 0 2px 8px rgba(0, 0, 0, 0.3)";
    batteryBody.style.display = "flex";
    batteryBody.style.flexDirection = "column";
    batteryBody.style.justifyContent = "flex-end";

    // Battery fill (charge level indicator) - fills from bottom
    this.batteryFill = document.createElement("div");
    this.batteryFill.style.position = "absolute";
    this.batteryFill.style.bottom = "0";
    this.batteryFill.style.left = "0";
    this.batteryFill.style.width = "100%";
    this.batteryFill.style.height = "0%";  // Will be updated dynamically
    this.batteryFill.style.transition = "height 0.5s ease, background-color 0.5s ease";
    this.batteryFill.style.borderRadius = "4px";
    batteryBody.appendChild(this.batteryFill);

    // Battery percentage text overlay
    this.batteryText = document.createElement("div");
    this.batteryText.style.position = "absolute";
    this.batteryText.style.width = "100%";
    this.batteryText.style.height = "100%";
    this.batteryText.style.display = "flex";
    this.batteryText.style.alignItems = "center";
    this.batteryText.style.justifyContent = "center";
    this.batteryText.style.fontSize = "16px";
    this.batteryText.style.fontWeight = "bold";
    this.batteryText.style.color = "#fff";
    this.batteryText.style.textShadow = "0 2px 4px rgba(0, 0, 0, 0.8)";
    this.batteryText.style.zIndex = "10";
    this.batteryText.innerText = "0%";
    batteryBody.appendChild(this.batteryText);

    // Battery power indicator (charging/discharging)
    this.batteryPowerText = document.createElement("div");
    this.batteryPowerText.style.position = "absolute";
    this.batteryPowerText.style.bottom = "-25px";
    this.batteryPowerText.style.width = "100%";
    this.batteryPowerText.style.textAlign = "center";
    this.batteryPowerText.style.fontSize = "12px";
    this.batteryPowerText.style.fontWeight = "600";
    this.batteryPowerText.innerText = "0 W";
    batteryBody.appendChild(this.batteryPowerText);

    // Battery capacity in kWh (below power text)
    this.batteryCapacityText = document.createElement("div");
    this.batteryCapacityText.style.position = "absolute";
    this.batteryCapacityText.style.bottom = "-45px";
    this.batteryCapacityText.style.width = "100%";
    this.batteryCapacityText.style.textAlign = "center";
    this.batteryCapacityText.style.fontSize = "12px";
    this.batteryCapacityText.style.fontWeight = "600";
    this.batteryCapacityText.style.color = "rgba(100, 180, 255, 0.9)";
    this.batteryCapacityText.innerText = "0 kWh";
    batteryBody.appendChild(this.batteryCapacityText);

    batteryContainer.appendChild(batteryBody);
    return batteryContainer;
  }

  _createHollowRectangle(initialText, isBorder = true, color = "rgba(238, 131, 9, 0.91)", width = "70px", height = "30px", fontsize = "20px") {
    const rectangle = document.createElement("div");
    rectangle.style.width = width;
    rectangle.style.height = height;
    rectangle.style.display = "flex";
    rectangle.style.alignItems = "center";
    rectangle.style.justifyContent = "center";
    rectangle.style.textAlign = "center";
    rectangle.style.borderRadius = "8px";  // Smoother corners
    rectangle.style.color = color;
    rectangle.style.fontSize = fontsize;
    rectangle.style.fontWeight = "600";  // Bolder text
    rectangle.style.cursor = "default";
    rectangle.style.backgroundColor = "rgba(20, 20, 20, 0.5)";  // Subtle background
    rectangle.style.backdropFilter = "blur(10px)";  // Blur effect
    rectangle.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.2)";  // Subtle shadow

    if (isBorder) {
      rectangle.style.border = "1px solid rgba(255, 255, 255, 0.15)";
    }

    const text = document.createElement("span");
    text.innerText = initialText;
    text.style.textAlign = "right";
    rectangle.appendChild(text);

    return rectangle;
  }

  _createVerticalLineWithDot(lowerLine) {
    const lineContainer = document.createElement("div");
    lineContainer.style.position = "relative";
    lineContainer.style.width = "3px";  // Slightly thicker
    // Shorter lines for compact phone layout
    const lineHeight = lowerLine ? 30 : 25;
    lineContainer.style.height = `${lineHeight}px`;
    lineContainer.style.backgroundColor = this.COLORS.LINE_COLOR;
    lineContainer.style.margin = "0";
    lineContainer.style.overflow = "visible";
    lineContainer.style.borderRadius = "2px";  // Rounded edges
    lineContainer.style.boxShadow = "0 0 8px rgba(204, 204, 204, 0.5)";  // Glow effect

    const solarStateObj = this._getSafeStateObject(this._config.PV.pv_power);
    if (!solarStateObj) return lineContainer;

    const pvPower = this._getSafeState(this._config.PV.pv_power, 0);

    if (pvPower === 0 && !lowerLine) {
      lineContainer.style.backgroundColor = "transparent";
      return lineContainer;
    }

    // Create the moving dot
    const dot = document.createElement("div");
    dot.style.position = "absolute";
    dot.style.width = "8px";
    dot.style.height = "8px";
    dot.style.borderRadius = "50%";
    dot.style.top = "0px";
    dot.style.left = "-3px";

    lineContainer.appendChild(dot);

    // Animation variables
    let position = 0;
    const maxPosition = lineHeight - 4;  // Use actual line height minus dot offset
    
    // Initialize speed and color (will be updated later)
    if (lowerLine) {
      this.verticalSpeed = 0.4;
      this.dotColor = this.COLORS.BATTERY_CHARGING;
    }
    const speed = lowerLine ? null : 0.4; // upperLine uses fixed speed

    const animate = () => {
      if (lowerLine) {
        position += this.verticalSpeed; // Use dynamic speed for lower line
        dot.style.backgroundColor = this.dotColor; // Use dynamic color
      } else {
        position += speed; // Use fixed speed for upper line
        dot.style.backgroundColor = this.COLORS.BATTERY_CHARGING;
      }

      if (position > maxPosition) {
        position = 0;
      }
      if (position < 0) {
        position = maxPosition;
      }

      dot.style.top = `${position}px`;
      requestAnimationFrame(animate);
    };

    // Start the animation
    animate();

    // Store reference for later updates
    if (lowerLine) {
      this.lowerVerticalDot = dot;
    } else {
      this.upperVerticalDot = dot;
    }

    return lineContainer;
  }

  _createHorizontalLineWithDot(leftLine) {
    const horizontalLineLength = this._config.horizontalLineLength || 70;

    const lineContainer = document.createElement("div");
    lineContainer.style.position = "relative";
    lineContainer.style.alignItems = "center";
    lineContainer.style.width = `${horizontalLineLength}px`;
    lineContainer.style.height = "3px";  // Slightly thicker
    lineContainer.style.backgroundColor = this.COLORS.LINE_COLOR;
    lineContainer.style.margin = "0";
    lineContainer.style.overflow = "visible";
    lineContainer.style.borderRadius = "2px";  // Rounded edges
    lineContainer.style.boxShadow = "0 0 8px rgba(204, 204, 204, 0.5)";  // Glow effect
    

    const powerFromGrid = this._getSafeState(this._config.grid.grid_import_power, 0);
    const dotColor = powerFromGrid === 0 ? this.COLORS.GRID_CONNECTED : "rgba(196, 24, 81, 0.9)";
    
    if (powerFromGrid === 0 && leftLine) {
      lineContainer.style.backgroundColor = "transparent";
      return lineContainer;
    }

    // Remove transform since line is now in a properly positioned container
    // lineContainer.style.transform = "translateY(60px)";
    // Create the moving dot
    const dot = document.createElement("div");
    dot.style.position = "absolute";
    dot.style.width = "8px";
    dot.style.height = "8px";
    dot.style.backgroundColor = dotColor;
    dot.style.borderRadius = "50%";
    dot.style.top = "-3px";
    dot.style.left = "0px";

    lineContainer.appendChild(dot);

    // Animation variables
    let position = 0;
    const maxPosition = parseFloat(horizontalLineLength);
    const speed = 0.4;

    const animate = () => {
      position += speed;
      if (position > maxPosition) {
        position = 0;
      }
      dot.style.left = `${position}px`;
      requestAnimationFrame(animate);
    };

    // Start the animation
    animate();

    return lineContainer;
  }

  _updateElectric() {
    if (!this._hass || !this._config.grid.grid_status) return;

    const powerFromGrid = this._getSafeState(this._config.grid.grid_import_power, 0);
    const gridConnectedObj = this._getSafeStateObject(this._config.grid.grid_connected);
    
    if (!gridConnectedObj) return;

    this._updateGridIcon(powerFromGrid, gridConnectedObj);
    this._updateGridText(powerFromGrid);
    this._updateSwitchIndicator();
    this._updateFanIndicators();
  }

  _updateGridIcon(powerFromGrid, gridConnectedObj) {
    const icon = this._cachedElements.electricIcon || this.electricIcon?.querySelector("ha-icon");
    if (!icon) return;

    const iconSize = this._config.icon_size || 32;
    const newIcon = gridConnectedObj.state === "1" ? 
      this._config.grid.grid_icon : 
      this._config.grid.grid_disconected_icon;

    let iconColor = powerFromGrid === 0 ? this.COLORS.GRID_CONNECTED : this.COLORS.GRID_IMPORTING;
    iconColor = gridConnectedObj.state === "1" ? iconColor : this.COLORS.GRID_DISCONNECTED;

    icon.style.color = iconColor;
    icon.style.fontSize = `${iconSize}px`;
    icon.setAttribute("icon", newIcon);

    this.electricIcon.style.backgroundColor = powerFromGrid === 0 ? "transparent" : "rgba(51, 30, 32, 0.9)";
  }

  _updateGridText(powerFromGrid) {
    const roundedPower = Math.round(powerFromGrid); // No decimals
    const color = powerFromGrid === 0 ? this.COLORS.GRID_NEUTRAL : this.COLORS.GRID_ACTIVE;
    
    this._updateTextContent(
      this.electricIcon,
      "state-text",
      `${roundedPower} W`,
      `${this._config.font_size}px`,
      color
    );
  }

  _updateSwitchIndicator() {
    const switchObj = this._getSafeStateObject(this._config.entity);
    if (!switchObj) return;

    const color = switchObj.state === "on" ? this.COLORS.SWITCH_ON : this.COLORS.SWITCH_OFF;
    this.electicityToSolarDot.style.backgroundColor = color;
  }

  _updateFanIndicators() {
  const fanConfigs = [
    { element: this.in1FanIcon, sensor: this._config.fans?.in1_fan, type: 'in', name: 'IN1' },
    { element: this.in2FanIcon, sensor: this._config.fans?.in2_fan, type: 'in', name: 'IN2' },
    { element: this.out1FanIcon, sensor: this._config.fans?.out1_fan, type: 'out', name: 'OUT1' },
    { element: this.out2FanIcon, sensor: this._config.fans?.out2_fan, type: 'out', name: 'OUT2' },
    { element: this.out3FanIcon, sensor: this._config.fans?.out3_fan, type: 'out', name: 'OUT3' }
  ];

  fanConfigs.forEach(config => {
    if (!config.sensor || !config.element) return;

    const fanObj = this._getSafeStateObject(config.sensor);
    if (!fanObj) return;

    const icon = config.element.querySelector("ha-icon");
    if (!icon) return;

    const onColor = config.type === 'in' ? this.COLORS.FAN_ON : this.COLORS.FAN_SPECIAL;
    const isOn = fanObj.state === "on" || fanObj.state === "On" || fanObj.state === "ON" || parseFloat(fanObj.state) > 0;
    const color = isOn ? onColor : this.COLORS.FAN_OFF;
    icon.style.color = color;
    
    if (isOn) {
      if (!config.element._rotating) {
        config.element._rotating = true;
        config.element._rotationAngle = 0;
        
        const rotate = () => {
          if (config.element._rotating) {
            config.element._rotationAngle = (config.element._rotationAngle + 6) % 360;
            config.element.style.transform = `rotate(${config.element._rotationAngle}deg)`;
            requestAnimationFrame(rotate);
          }
        };
        rotate();
      }
    } else {
      config.element._rotating = false;
      config.element.style.transform = 'rotate(0deg)';
    }
  });
}

  _updateSolar() {
    this._updateSolarPanels();
    this._updateTodayProduction();
    this._updatePVProduction();
    this._updateHouseConsumption();
    this._updateBattery();
    this._updateCurrentDisplays();
  }

  _updateSolarPanels() {
    this.solarPanelItems.forEach((item) => {
      const sensorState = this._getSafeStateObject(this._config.PV.power?.[item.sensorKey]);
      const sensorState2 = this._getSafeStateObject(this._config.PV.current?.[item.sensorKey]);
      const sensorState0 = this._getSafeStateObject(this._config.PV.ids?.[item.sensorKey]);

      if (!sensorState || !sensorState2 || !sensorState0) {
        item.label.textContent = "X";
        return;
      }

      item.label0.textContent = `${sensorState0.state}`;
      item.label.textContent = `${Math.round(sensorState.state)} W`; // No decimals
      item.label2.textContent = `${Math.round(sensorState2.state)} A`; // No decimals
      
      const pvPower = parseFloat(sensorState.state);
      item.icon.style.color = pvPower > 0 ? this.COLORS.PV_ACTIVE : this.COLORS.PV_INACTIVE;
    });
  }

  _updateTodayProduction() {
    if (!this._config.today_production) return;

    const stateObj = this._getSafeStateObject(this._config.today_production);
    if (stateObj) {
      this.productionRectangle.innerText = `${stateObj.state} kWh`;
    }
  }

  _updatePVProduction() {
    if (!this._config.PV.pv_power) return;

    const pvProduction = this._getSafeState(this._config.PV.pv_power, 0);
    const icon = this._cachedElements.solarIcon || this.solarContainer?.querySelector("ha-icon");
    
    if (icon) {
      const newIcon = pvProduction > 0 ? this._config.solarPowerIcon : this._config.nightIcon;
      icon.setAttribute("icon", newIcon);
      icon.style.color = pvProduction > 0 ? this.COLORS.PV_ICON_ACTIVE : this.COLORS.PV_INACTIVE;
      
      this.solarContainer.style.backgroundColor = pvProduction > 0 ? "transparent" : "rgba(46, 45, 45, 0.9)";
    }

    const roundedPower = Math.round(pvProduction); // No decimals
    const color = pvProduction > 0 ? this.COLORS.PV_TEXT_ACTIVE : this.COLORS.PV_TEXT_INACTIVE;
    
    this._updateTextContent(
      this.solarContainer,
      "state-text",
      `${roundedPower} W`,
      `${this._config.font_size}px`,
      color
    );
  }

  _updateHouseConsumption() {
    if (!this._config.house_consumption) return;

    const pvProduction = this._getSafeState(this._config.PV.pv_power, 0);
    const houseConsumption = this._getSafeState(this._config.house_consumption, 0);
    const instantConsumption = this._getSafeState(this._config.house_energy_meter, 0);
    const totalPowerMeter = this._getSafeState(this._config.house_total_power_meter, 0);

    this._updateHouseIcon(pvProduction);
    this._updateHouseText(houseConsumption, instantConsumption, totalPowerMeter, pvProduction);
  }

  _updateHouseIcon(pvProduction) {
    const icon = this._cachedElements.houseIcon || this.house?.querySelector("ha-icon");
    if (!icon) return;

    const newIcon = pvProduction > 0 ? this._config.house_icon : "mdi:home-alert-outline";
    icon.style.color = pvProduction > 0 ? this.COLORS.HOUSE_ACTIVE : this.COLORS.HOUSE_ACTIVE;
    icon.style.fontSize = "32px"; // Make icon larger and visible
    icon.setAttribute("icon", newIcon);

    // Keep background transparent so icon is visible
    this.house.style.backgroundColor = "transparent";
  }

  _updateHouseText(houseConsumption, instantConsumption, _totalPowerMeter, pvProduction) {
    const houseColor = pvProduction === 0 ? "rgba(211, 6, 6, 0.9)" : "rgba(182, 179, 26, 0.9)";
    const meterColor = pvProduction === 0 ? "rgba(248, 246, 8, 0.9)" : "rgba(5, 183, 94, 0.93)";

    // Update house consumption text
    if (this.houseConsumptionText) {
      this.houseConsumptionText.innerText = `${Math.round(houseConsumption)} W`;
      this.houseConsumptionText.style.color = houseColor;
    }

    // Update total power meter text
    if (this.TotalPowerMeter) {
      this.TotalPowerMeter.innerText = `${Math.round(instantConsumption)} W`;
      this.TotalPowerMeter.style.color = meterColor;
    }
  }

  _updateBattery() {
    this._updateBatteryVisual();
    this._updateBatteryLabels();
  }

  _updateBatteryVisual() {
    if (!this.batteryFill || !this.batteryText || !this.batteryPowerText) return;

    const batteryPercentage = this._getSafeState(this._config.battery.percentage, 0);
    const chargingCurrent = this._getSafeState(this._config.battery.charging_current, 0);
    const batteryPower = this._getSafeState(this._config.battery.charging_power, 0);

    // Update battery fill height (vertical)
    this.batteryFill.style.height = `${batteryPercentage}%`;

    // 10-step gradient color scheme based on battery percentage
    // Red (0-10%) -> Orange (10-30%) -> Yellow (30-50%) -> Yellow-Green (50-70%) -> Green (70-100%)
    let fillColor, glowColor;

    if (batteryPercentage >= 90) {
      // 90-100%: Deep Green
      fillColor = "linear-gradient(180deg, #059669, #047857)";
      glowColor = "rgba(5, 150, 105, 0.6)";
    } else if (batteryPercentage >= 80) {
      // 80-90%: Green
      fillColor = "linear-gradient(180deg, #10b981, #059669)";
      glowColor = "rgba(16, 185, 129, 0.6)";
    } else if (batteryPercentage >= 70) {
      // 70-80%: Light Green
      fillColor = "linear-gradient(180deg, #34d399, #10b981)";
      glowColor = "rgba(52, 211, 153, 0.6)";
    } else if (batteryPercentage >= 60) {
      // 60-70%: Yellow-Green
      fillColor = "linear-gradient(180deg, #84cc16, #65a30d)";
      glowColor = "rgba(132, 204, 22, 0.6)";
    } else if (batteryPercentage >= 50) {
      // 50-60%: Lime
      fillColor = "linear-gradient(180deg, #a3e635, #84cc16)";
      glowColor = "rgba(163, 230, 53, 0.6)";
    } else if (batteryPercentage >= 40) {
      // 40-50%: Yellow
      fillColor = "linear-gradient(180deg, #fde047, #facc15)";
      glowColor = "rgba(253, 224, 71, 0.6)";
    } else if (batteryPercentage >= 30) {
      // 30-40%: Amber
      fillColor = "linear-gradient(180deg, #fbbf24, #f59e0b)";
      glowColor = "rgba(251, 191, 36, 0.6)";
    } else if (batteryPercentage >= 20) {
      // 20-30%: Orange
      fillColor = "linear-gradient(180deg, #fb923c, #f97316)";
      glowColor = "rgba(251, 146, 60, 0.6)";
    } else if (batteryPercentage >= 10) {
      // 10-20%: Deep Orange
      fillColor = "linear-gradient(180deg, #f97316, #ea580c)";
      glowColor = "rgba(249, 115, 22, 0.6)";
    } else {
      // 0-10%: Red (Critical)
      fillColor = "linear-gradient(180deg, #ef4444, #dc2626)";
      glowColor = "rgba(239, 68, 68, 0.6)";
    }

    // Add pulsing effect if charging/discharging
    if (Math.abs(chargingCurrent) > 0.1) {
      this.batteryFill.style.animation = "batteryPulse 2s ease-in-out infinite";
      // Add animation keyframes if not exists
      if (!document.getElementById('battery-pulse-style')) {
        const style = document.createElement('style');
        style.id = 'battery-pulse-style';
        style.textContent = `
          @keyframes batteryPulse {
            0%, 100% { opacity: 0.8; }
            50% { opacity: 1; }
          }
        `;
        document.head.appendChild(style);
      }
    } else {
      this.batteryFill.style.animation = "none";
    }

    this.batteryFill.style.background = fillColor;
    this.batteryFill.style.boxShadow = `0 0 15px ${glowColor}`;

    // Hide battery percentage text (it's already shown in the left label)
    this.batteryText.style.display = "none";

    // Update power text with charging/discharging indicator
    const powerText = Math.round(batteryPower);
    const direction = chargingCurrent > 0 ? "C" : chargingCurrent < 0 ? "D" : "I";
    this.batteryPowerText.innerText = `${direction} ${powerText} W`;
    this.batteryPowerText.style.color = chargingCurrent > 0 ? "#1013b9ff" : chargingCurrent < 0 ? "#a50808ff" : "#9ca3af";

    // Update animation based on charging/discharging
    if (chargingCurrent < 0) {
      this.dotColor = this.COLORS.BATTERY_DISCHARGING;
      this.verticalSpeed = -0.4; // Reverse direction for discharging
    } else {
      this.dotColor = this.COLORS.BATTERY_CHARGING;
      this.verticalSpeed = 0.4; // Normal direction for charging
    }

    // Update battery capacity in kWh
    if (this.batteryCapacityLabel) {
      if (this._config.battery?.capacity_kwh) {
        const capacityKwh = this._getSafeState(this._config.battery.capacity_kwh, 0);
        this.batteryCapacityLabel.innerText = `${capacityKwh.toFixed(2)} kWh`;
      } else {
        this.batteryCapacityLabel.innerText = "0.00 kWh";
      }
    }
  }

  _updateBatteryLabels() {
    const batteryPercentage = this._getSafeStateObject(this._config.battery.percentage);
    const batteryVoltage = this._getSafeStateObject(this._config.battery.voltage);

    if (batteryPercentage && this.batteryPercentage) {
      this.batteryPercentage.innerText = `${parseFloat(batteryPercentage.state).toFixed(2)}%`;
    }

    if (batteryVoltage && this.batteryVoltage) {
      this.batteryVoltage.innerText = `${parseFloat(batteryVoltage.state).toFixed(2)}V`;
    }
  }

  _updateCurrentDisplays() {
    // Update charging current display
    if (this.chargeCurrent) {
      const chargingCurrent = this._getSafeState(this._config.battery.charging_current, 0);
      const color = chargingCurrent >= 0 ? this.COLORS.BATTERY_CHARGE_POSITIVE : this.COLORS.BATTERY_CHARGE_NEGATIVE;
      
      this.chargeCurrent.style.color = color;
      this.chargeCurrent.innerText = `     ${chargingCurrent.toFixed(2)}A`;
    }

    // Update PV current display
    if (this.totalPVcurrent) {
      const pvCurrent = this._getSafeState(this._config.PV.pv_current, 0);
      this.totalPVcurrent.innerText = `${Math.round(pvCurrent)}A`; // No decimals
    }
  }

  _createIcon(iconName, width = "100px", height = "100px") {
    const iconSize = this._config.icon_size || 32;

    const iconContainer = document.createElement("div");
    iconContainer.style.width = width;
    iconContainer.style.height = height;
    iconContainer.style.display = "flex";
    iconContainer.style.alignItems = "center";
    iconContainer.style.justifyContent = "center";
    iconContainer.style.backgroundColor = "rgba(30, 30, 30, 0.6)";  // Subtle background
    iconContainer.style.borderRadius = "50%";
    iconContainer.style.fontSize = `${iconSize}px`;
    iconContainer.style.border = "2px solid rgba(255, 255, 255, 0.2)";
    iconContainer.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.3)";  // Add depth
    iconContainer.style.flexDirection = "column";
    iconContainer.style.padding = "12px";  // More padding
    iconContainer.style.gap = "8px";
    iconContainer.style.transition = "all 0.3s ease";  // Smooth transitions

    const style = document.createElement('style');
    style.textContent = `
      ha-icon {
        --mdc-icon-size: ${iconSize}px !important;
        width: ${iconSize}px !important;
        height: ${iconSize}px !important;
        font-size: ${iconSize}px !important;
      }
    `;
    iconContainer.appendChild(style);

    const icon = document.createElement("ha-icon");
    icon.setAttribute("icon", iconName);
    icon.style.width = `${iconSize}px`;
    icon.style.height = `${iconSize}px`;
    icon.style.setProperty('--mdc-icon-size', `${iconSize}px`);
    icon.style.color = this.COLORS.HOUSE_ACTIVE; // Default visible color
    icon.style.fontSize = `${iconSize}px`;
    icon.style.flexShrink = "0";

    iconContainer.appendChild(icon);
    return iconContainer;
  }

  _handleClick(entity) {
    if (entity && this._hass) {
      this._hass.callService("homeassistant", "toggle", {
        entity_id: entity,
      });
    }
  }

  _showMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true
    }));
  }

  _createIconWithImage(width = "100px", height = "200px") {
    const iconContainer = document.createElement("div");
    iconContainer.style.width = width;
    iconContainer.style.height = height;
    iconContainer.style.display = "flex";
    iconContainer.style.alignItems = "center";
    iconContainer.style.justifyContent = "center";
    iconContainer.style.backgroundColor = "rgba(30, 30, 30, 0.6)";
    iconContainer.style.borderRadius = "12px";
    iconContainer.style.overflow = "hidden";
    iconContainer.style.border = "2px solid rgba(255, 255, 255, 0.2)";
    iconContainer.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.3)";

    const img = document.createElement("img");
    img.src = "/local/community/solarCard/mppSolar4.jpg";
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "contain";
    img.style.opacity = "0.9";
    img.alt = "MPP Solar";

    iconContainer.appendChild(img);
    return iconContainer;
  }
}

// Define the custom element
customElements.define("solar-card", SolarCard);

// Register card with Home Assistant
window.customCards = window.customCards || [];
window.customCards.push({
  type: "solar-card",
  name: "Solar Power Monitoring Card",
  description: "A custom card for monitoring MPP solar power system with grid, PV panels, and battery status",
  preview: true
});

window.addEventListener('load', () => {
  const mdiStyle = document.createElement("link");
  mdiStyle.setAttribute("rel", "stylesheet");
  mdiStyle.setAttribute("href", "https://cdn.jsdelivr.net/npm/@mdi/font@latest/css/materialdesignicons.min.css");
  document.head.appendChild(mdiStyle);
});

